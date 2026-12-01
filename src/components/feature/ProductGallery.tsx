import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────
// Galerie média des fiches détail (annonce, produit, service).
// • visuel principal compact, à gauche du bloc d'informations
// • miniatures cliquables : le visuel principal change immédiatement
// • flèches précédent / suivant directement sur le visuel
// • clic sur le visuel → plein écran (zoom) avec navigation clavier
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
  maxHeightClass = 'max-h-[260px] sm:max-h-[300px] lg:max-h-[330px]',
}: ProductGalleryProps) {
  // On garde une liste stable et dédupliquée, sans entrées vides.
  const list = useMemo(() => [...new Set((images || []).filter(Boolean))], [images]);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);

  // Nouveau contenu (autre fiche) → on revient au premier visuel.
  const signature = list.join('|');
  useEffect(() => {
    setActive(0);
  }, [signature]);

  const safeActive = list.length === 0 ? 0 : Math.min(Math.max(active, 0), list.length - 1);
  const currentImage = list[safeActive] || '';

  const selectImage = useCallback((index: number) => {
    setActive(index);
  }, []);

  const step = useCallback(
    (dir: number) => {
      if (list.length < 2) return;
      setActive((current) => {
        const safe = Math.min(Math.max(current, 0), list.length - 1);
        return (safe + dir + list.length) % list.length;
      });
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
      <div className="w-full">
        {/* Visuel principal compact */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setZoom(true)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setZoom(true); }}
          className={`group relative w-full aspect-[5/4] ${maxHeightClass} bg-background-100 rounded-xl overflow-hidden border border-background-200/70 cursor-zoom-in`}
          aria-label={`Agrandir : ${alt}`}
        >
          <img
            key={currentImage}
            src={currentImage}
            alt={`${alt} ${safeActive + 1}`}
            title={alt}
            className="w-full h-full object-cover object-top"
          />
          {overlay}

          {/* Flèches : changement d'image immédiat, même sans miniatures visibles */}
          {list.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); step(-1); }}
                aria-label="Image précédente"
                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-background-50/85 text-foreground-800 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer border border-background-200/70"
              >
                <i className="ri-arrow-left-s-line text-lg"></i>
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); step(1); }}
                aria-label="Image suivante"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-background-50/85 text-foreground-800 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer border border-background-200/70"
              >
                <i className="ri-arrow-right-s-line text-lg"></i>
              </button>
            </>
          )}

          <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-foreground-950/55 text-background-50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <i className="ri-zoom-in-line text-sm"></i>
          </span>
          {list.length > 1 && (
            <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full bg-foreground-950/55 text-background-50 text-[10px] font-semibold">
              {safeActive + 1} / {list.length}
            </span>
          )}
        </div>

        {/* Miniatures : un clic remplace le visuel principal */}
        {list.length > 1 && (
          <div className="flex items-center gap-2 mt-2.5 overflow-x-auto no-scrollbar">
            {list.map((img, index) => {
              const selected = safeActive === index;
              return (
                <button
                  key={`${img}-${index}`}
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); selectImage(index); }}
                  aria-label={`Afficher l'image ${index + 1}`}
                  aria-pressed={selected}
                  className={`w-12 h-12 md:w-14 md:h-14 rounded-lg overflow-hidden border-2 flex-shrink-0 cursor-pointer transition-colors ${
                    selected
                      ? 'border-primary-500'
                      : 'border-background-200/70 hover:border-primary-300'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${alt} ${index + 1}`}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-cover object-top transition-opacity ${selected ? 'opacity-100' : 'opacity-80 hover:opacity-100'}`}
                  />
                </button>
              );
            })}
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
            key={currentImage}
            src={currentImage}
            alt={alt}
            className="max-h-[86vh] max-w-full object-contain rounded-lg"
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
          {list.length > 1 && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
              {list.map((img, index) => (
                <button
                  key={`dot-${img}-${index}`}
                  type="button"
                  onClick={() => selectImage(index)}
                  aria-label={`Visuel ${index + 1}`}
                  className={`w-2.5 h-2.5 rounded-full transition-colors cursor-pointer ${
                    safeActive === index ? 'bg-white' : 'bg-white/35 hover:bg-white/60'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}