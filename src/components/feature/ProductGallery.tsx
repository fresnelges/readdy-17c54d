import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────
// Galerie média des fiches détail (annonce, produit, service).
// • visuel principal compact, à gauche du bloc d'informations
// • l'image est TOUJOURS affichée en entier (object-contain), jamais
//   rognée, dans un cadre de hauteur maîtrisée
// • miniatures cliquables : le visuel principal change réellement
// • flèches précédent / suivant directement sur le visuel
// • clic sur le visuel → plein écran (zoom) avec navigation clavier
// • aucun positionnement « sticky » : la galerie ne flotte pas au-dessus
//   du contenu pendant le défilement
// ─────────────────────────────────────────────────────────────

interface ProductGalleryProps {
  images: string[];
  alt: string;
  /** Badges posés sur le visuel (type de contenu, « à la une »…). */
  overlay?: ReactNode;
  /** Hauteur du cadre du visuel principal. */
  heightClass?: string;
}

export default function ProductGallery({
  images,
  alt,
  overlay,
  heightClass = 'h-[200px] sm:h-[240px] lg:h-[280px]',
}: ProductGalleryProps) {
  // Liste stable et dédupliquée, sans entrées vides ni doublons.
  const list = useMemo(() => {
    const cleaned = (images || [])
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean);
    return [...new Set(cleaned)];
  }, [images]);

  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const thumbsRef = useRef<HTMLDivElement>(null);

  // Nouveau contenu (autre fiche) → on revient au premier visuel.
  const signature = list.join('|');
  useEffect(() => {
    setActive(0);
    setFailed({});
  }, [signature]);

  const total = list.length;
  const safeActive = total === 0 ? 0 : Math.min(Math.max(active, 0), total - 1);
  const currentImage = list[safeActive] || '';
  const currentFailed = !currentImage || Boolean(failed[currentImage]);

  // Changement d'image : met aussi la miniature sélectionnée en évidence.
  const selectImage = useCallback(
    (index: number) => {
      if (total === 0) return;
      const bounded = Math.min(Math.max(index, 0), total - 1);
      setActive(bounded);
      const container = thumbsRef.current;
      const target = container?.children?.[bounded] as HTMLElement | undefined;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    [total],
  );

  const step = useCallback(
    (dir: number) => {
      if (total < 2) return;
      setActive((current) => {
        const safe = Math.min(Math.max(current, 0), total - 1);
        return (safe + dir + total) % total;
      });
    },
    [total],
  );

  // Navigation clavier dans le zoom plein écran + blocage du scroll de fond.
  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoom(false);
      if (event.key === 'ArrowRight') step(1);
      if (event.key === 'ArrowLeft') step(-1);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [zoom, step]);

  if (total === 0) {
    return (
      <div className={`w-full ${heightClass} bg-background-100 rounded-xl border border-background-200/70 flex items-center justify-center`}>
        <i className="ri-image-line text-4xl text-foreground-300"></i>
      </div>
    );
  }

  return (
    <>
      <div className="w-full">
        {/* Visuel principal : image entière, hauteur maîtrisée */}
        <div
          className={`relative w-full ${heightClass} bg-background-100 rounded-xl overflow-hidden border border-background-200/70`}
        >
          <button
            type="button"
            onClick={() => setZoom(true)}
            aria-label={`Agrandir l'image de ${alt}`}
            className="group absolute inset-0 w-full h-full flex items-center justify-center cursor-zoom-in bg-transparent border-0 p-0"
          >
            {currentFailed ? (
              <span className="flex flex-col items-center gap-1.5 text-foreground-300">
                <i className="ri-image-line text-3xl"></i>
                <span className="text-[11px] text-foreground-400">Aperçu indisponible</span>
              </span>
            ) : (
              <img
                key={currentImage}
                src={currentImage}
                alt={`${alt} — visuel ${safeActive + 1}`}
                title={alt}
                decoding="async"
                className="w-full h-full object-contain p-2 select-none"
                onError={() => setFailed((prev) => ({ ...prev, [currentImage]: true }))}
              />
            )}

            {/* Badges : purement décoratifs, ils ne doivent jamais bloquer un clic */}
            <span className="pointer-events-none absolute inset-0 block">{overlay}</span>

            <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-foreground-950/55 text-background-50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <i className="ri-zoom-in-line text-sm"></i>
            </span>
            {total > 1 && (
              <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full bg-foreground-950/55 text-background-50 text-[10px] font-semibold">
                {safeActive + 1} / {total}
              </span>
            )}
          </button>

          {/* Flèches : changement d'image immédiat */}
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="Image précédente"
                className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-background-50/90 text-foreground-800 flex items-center justify-center cursor-pointer border border-background-200/70 hover:bg-background-50"
              >
                <i className="ri-arrow-left-s-line text-lg"></i>
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="Image suivante"
                className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-background-50/90 text-foreground-800 flex items-center justify-center cursor-pointer border border-background-200/70 hover:bg-background-50"
              >
                <i className="ri-arrow-right-s-line text-lg"></i>
              </button>
            </>
          )}
        </div>

        {/* Miniatures : un clic remplace réellement le visuel principal */}
        {total > 1 && (
          <>
            <div
              ref={thumbsRef}
              className="mt-2.5 flex gap-2 overflow-x-auto pb-1"
              role="group"
              aria-label={`Autres visuels de ${alt}`}
            >
              {list.map((img, index) => {
                const selected = safeActive === index;
                return (
                  <button
                    key={`${img}-${index}`}
                    type="button"
                    onClick={() => selectImage(index)}
                    aria-label={`Afficher l'image ${index + 1}`}
                    aria-pressed={selected}
                    className={`relative flex-shrink-0 w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden border-2 bg-background-100 flex items-center justify-center cursor-pointer transition-colors ${
                      selected
                        ? 'border-primary-500'
                        : 'border-background-200/70 hover:border-primary-300'
                    }`}
                  >
                    {failed[img] ? (
                      <i className="ri-image-line text-foreground-300"></i>
                    ) : (
                      <img
                        src={img}
                        alt={`${alt} — miniature ${index + 1}`}
                        decoding="async"
                        onError={() => setFailed((prev) => ({ ...prev, [img]: true }))}
                        className={`w-full h-full object-contain p-0.5 ${selected ? 'opacity-100' : 'opacity-75 hover:opacity-100'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-foreground-400 flex items-center gap-1">
              <i className="ri-zoom-in-line"></i>
              Cliquez sur une image pour l&apos;agrandir
            </p>
          </>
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
          {total > 1 && (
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
            key={`zoom-${currentImage}`}
            src={currentImage}
            alt={alt}
            className="max-h-[86vh] max-w-full object-contain rounded-lg"
          />
          {total > 1 && (
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Visuel suivant"
              className="absolute right-3 md:right-6 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
            >
              <i className="ri-arrow-right-s-line text-xl"></i>
            </button>
          )}
          {total > 1 && (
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