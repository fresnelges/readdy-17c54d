import { useRef, useState } from 'react';
import { uploadEventVideo, uploadMediaFile, EVENT_MEDIA_LIMITS } from '@/hooks/useUpload';
import type { EventImage, EventVideo } from '@/lib/eventMedia';

interface Props {
  cover: string;
  images: EventImage[];
  videos: EventVideo[];
  onCoverChange: (url: string) => void;
  onImagesChange: (images: EventImage[]) => void;
  onVideosChange: (videos: EventVideo[]) => void;
}

const FIELD = 'w-full px-2.5 py-1.5 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

/**
 * Éditeur de médias d'un événement.
 * Écrit dans les colonnes réelles : cover_image, images (jsonb), videos (jsonb).
 * Aucune donnée n'est inventée : seuls les fichiers réellement téléversés
 * apparaissent, avec leur URL de stockage Zifek.
 */
export default function EventMediaEditor({ cover, images, videos, onCoverChange, onImagesChange, onVideosChange }: Props) {
  const coverInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const posterInputs = useRef<Record<number, HTMLInputElement | null>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const fail = (err: unknown, fallback: string) => {
    setError(err instanceof Error ? err.message : fallback);
  };

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    setBusy('cover');
    setError('');
    try {
      onCoverChange(await uploadMediaFile(file, 'events/covers'));
    } catch (err) {
      fail(err, "L'affiche n'a pas pu être envoyée.");
    } finally {
      setBusy('');
      if (coverInput.current) coverInput.current.value = '';
    }
  };

  const uploadImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy('images');
    setError('');
    try {
      const added: EventImage[] = [];
      for (const file of Array.from(files).slice(0, 12)) {
        const url = await uploadMediaFile(file, 'events/gallery');
        added.push({ url, caption: null, thumbnail_url: null });
      }
      onImagesChange([...images, ...added]);
    } catch (err) {
      fail(err, "Les photos n'ont pas pu être envoyées.");
    } finally {
      setBusy('');
      if (galleryInput.current) galleryInput.current.value = '';
    }
  };

  const uploadVideos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy('videos');
    setError('');
    try {
      const added: EventVideo[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadEventVideo(file);
        added.push({ url, title: null, thumbnail_url: null, mime_type: file.type || 'video/mp4' });
      }
      onVideosChange([...videos, ...added]);
    } catch (err) {
      fail(err, "Les vidéos n'ont pas pu être envoyées.");
    } finally {
      setBusy('');
      if (videoInput.current) videoInput.current.value = '';
    }
  };

  const uploadPoster = async (index: number, file: File | undefined) => {
    if (!file) return;
    setBusy(`poster-${index}`);
    setError('');
    try {
      const url = await uploadMediaFile(file, 'events/posters');
      const next = videos.map((v, i) => (i === index ? { ...v, thumbnail_url: url } : v));
      onVideosChange(next);
    } catch (err) {
      fail(err, "La miniature n'a pas pu être envoyée.");
    } finally {
      setBusy('');
    }
  };

  const patchImage = (index: number, patch: Partial<EventImage>) => {
    onImagesChange(images.map((img, i) => (i === index ? { ...img, ...patch } : img)));
  };

  const patchVideo = (index: number, patch: Partial<EventVideo>) => {
    onVideosChange(videos.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  };

  return (
    <div className="space-y-4 rounded-lg border border-background-200/70 bg-background-100/40 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-foreground-900 flex items-center gap-1.5">
          <i className="ri-gallery-line text-primary-600"></i>Médias de l&apos;événement
        </h4>
        <span className="text-[10px] text-foreground-400 whitespace-nowrap">
          {images.length} photo{images.length > 1 ? 's' : ''} · {videos.length} vidéo{videos.length > 1 ? 's' : ''}
        </span>
      </div>

      {/* Affiche */}
      <div>
        <label className="block text-[11px] font-semibold text-foreground-600 mb-1.5">
          Affiche de couverture <span className="font-normal text-foreground-400">(image principale)</span>
        </label>
        <div className="flex items-center gap-3">
          <div className="w-24 h-16 rounded-md overflow-hidden bg-background-200/60 flex items-center justify-center flex-shrink-0">
            {cover ? (
              <img src={cover} alt="Affiche de l'événement" className="w-full h-full object-cover object-top" />
            ) : (
              <i className="ri-image-line text-foreground-400"></i>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => coverInput.current?.click()}
              disabled={busy === 'cover'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
            >
              <i className={busy === 'cover' ? 'ri-loader-4-line animate-spin' : 'ri-upload-2-line'}></i>
              {busy === 'cover' ? 'Envoi…' : cover ? "Remplacer l'affiche" : 'Choisir une affiche'}
            </button>
            {cover && (
              <button
                type="button"
                onClick={() => onCoverChange('')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-50 border border-background-200/70 text-[11px] font-medium text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-delete-bin-line"></i>Retirer
              </button>
            )}
          </div>
          <input
            ref={coverInput}
            type="file"
            accept={EVENT_MEDIA_LIMITS.image.accept}
            className="hidden"
            onChange={(e) => void uploadCover(e.target.files?.[0])}
          />
        </div>
        <p className="text-[10px] text-foreground-400 mt-1">JPG, PNG ou WebP · {EVENT_MEDIA_LIMITS.image.label} maximum.</p>
      </div>

      {/* Photos */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label className="text-[11px] font-semibold text-foreground-600">
            Galerie photo <span className="font-normal text-foreground-400">(toutes les images)</span>
          </label>
          <button
            type="button"
            onClick={() => galleryInput.current?.click()}
            disabled={busy === 'images'}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-500 text-background-50 text-[10px] font-semibold whitespace-nowrap hover:bg-secondary-600 transition-colors cursor-pointer disabled:opacity-50"
          >
            <i className={busy === 'images' ? 'ri-loader-4-line animate-spin' : 'ri-add-line'}></i>
            {busy === 'images' ? 'Envoi…' : 'Ajouter des photos'}
          </button>
        </div>
        <input
          ref={galleryInput}
          type="file"
          accept={EVENT_MEDIA_LIMITS.image.accept}
          multiple
          className="hidden"
          onChange={(e) => void uploadImages(e.target.files)}
        />
        {images.length === 0 ? (
          <p className="text-[11px] text-foreground-400 py-3 text-center border border-dashed border-background-300 rounded-md">
            Aucune photo pour le moment.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {images.map((img, index) => (
              <div key={`${img.url}-${index}`} className="rounded-md border border-background-200/70 bg-background-50 p-2">
                <div className="h-20 rounded overflow-hidden bg-background-100 mb-1.5">
                  <img src={img.url} alt={img.caption || `Photo ${index + 1}`} className="w-full h-full object-cover object-top" />
                </div>
                <input
                  className={FIELD}
                  value={img.caption || ''}
                  onChange={(e) => patchImage(index, { caption: e.target.value })}
                  placeholder="Légende (optionnel)"
                />
                <div className="flex items-center gap-1 mt-1.5">
                  <button
                    type="button"
                    onClick={() => onImagesChange(move(images, index, index - 1))}
                    disabled={index === 0}
                    className="w-7 h-7 rounded bg-background-100 text-foreground-600 hover:bg-background-200/70 cursor-pointer disabled:opacity-30 flex items-center justify-center"
                    aria-label="Déplacer avant"
                  >
                    <i className="ri-arrow-up-line text-xs"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => onImagesChange(move(images, index, index + 1))}
                    disabled={index === images.length - 1}
                    className="w-7 h-7 rounded bg-background-100 text-foreground-600 hover:bg-background-200/70 cursor-pointer disabled:opacity-30 flex items-center justify-center"
                    aria-label="Déplacer après"
                  >
                    <i className="ri-arrow-down-line text-xs"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => onImagesChange(images.filter((_, i) => i !== index))}
                    className="w-7 h-7 rounded bg-background-100 text-red-600 hover:bg-red-50 cursor-pointer flex items-center justify-center ml-auto"
                    aria-label="Supprimer la photo"
                  >
                    <i className="ri-delete-bin-line text-xs"></i>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Vidéos */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label className="text-[11px] font-semibold text-foreground-600">
            Vidéos <span className="font-normal text-foreground-400">(bande-annonce, captation)</span>
          </label>
          <button
            type="button"
            onClick={() => videoInput.current?.click()}
            disabled={busy === 'videos'}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-500 text-background-50 text-[10px] font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer disabled:opacity-50"
          >
            <i className={busy === 'videos' ? 'ri-loader-4-line animate-spin' : 'ri-video-add-line'}></i>
            {busy === 'videos' ? 'Envoi…' : 'Ajouter une vidéo'}
          </button>
        </div>
        <input
          ref={videoInput}
          type="file"
          accept={EVENT_MEDIA_LIMITS.video.accept}
          multiple
          className="hidden"
          onChange={(e) => void uploadVideos(e.target.files)}
        />
        {videos.length === 0 ? (
          <p className="text-[11px] text-foreground-400 py-3 text-center border border-dashed border-background-300 rounded-md">
            Aucune vidéo pour le moment.
          </p>
        ) : (
          <div className="space-y-2">
            {videos.map((video, index) => (
              <div key={`${video.url}-${index}`} className="rounded-md border border-background-200/70 bg-background-50 p-2">
                <div className="flex gap-2">
                  <div className="w-24 h-14 rounded overflow-hidden bg-background-100 flex-shrink-0 flex items-center justify-center">
                    {video.thumbnail_url ? (
                      <img src={video.thumbnail_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <i className="ri-video-line text-foreground-400"></i>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      className={FIELD}
                      value={video.title || ''}
                      onChange={(e) => patchVideo(index, { title: e.target.value })}
                      placeholder="Titre de la vidéo"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => posterInputs.current[index]?.click()}
                        disabled={busy === `poster-${index}`}
                        className="flex items-center gap-1 px-2 py-1 rounded-full bg-background-100 text-foreground-700 text-[10px] font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <i className={busy === `poster-${index}` ? 'ri-loader-4-line animate-spin' : 'ri-image-add-line'}></i>
                        Miniature
                      </button>
                      <a
                        href={video.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 px-2 py-1 rounded-full bg-background-100 text-foreground-700 text-[10px] font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap no-underline"
                      >
                        <i className="ri-external-link-line"></i>Ouvrir
                      </a>
                      <button
                        type="button"
                        onClick={() => onVideosChange(move(videos, index, index - 1))}
                        disabled={index === 0}
                        className="w-6 h-6 rounded bg-background-100 text-foreground-600 hover:bg-background-200/70 cursor-pointer disabled:opacity-30 flex items-center justify-center"
                        aria-label="Déplacer avant"
                      >
                        <i className="ri-arrow-up-line text-[10px]"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVideosChange(move(videos, index, index + 1))}
                        disabled={index === videos.length - 1}
                        className="w-6 h-6 rounded bg-background-100 text-foreground-600 hover:bg-background-200/70 cursor-pointer disabled:opacity-30 flex items-center justify-center"
                        aria-label="Déplacer après"
                      >
                        <i className="ri-arrow-down-line text-[10px]"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVideosChange(videos.filter((_, i) => i !== index))}
                        className="w-6 h-6 rounded bg-background-100 text-red-600 hover:bg-red-50 cursor-pointer flex items-center justify-center ml-auto"
                        aria-label="Supprimer la vidéo"
                      >
                        <i className="ri-delete-bin-line text-[10px]"></i>
                      </button>
                    </div>
                  </div>
                </div>
                <input
                  ref={(el) => { posterInputs.current[index] = el; }}
                  type="file"
                  accept={EVENT_MEDIA_LIMITS.image.accept}
                  className="hidden"
                  onChange={(e) => void uploadPoster(index, e.target.files?.[0])}
                />
              </div>
            ))}
          </div>
        )}
        <p className="text-[10px] text-foreground-400 mt-1">
          MP4 ou WebM · {EVENT_MEDIA_LIMITS.video.label} maximum par vidéo. Les fichiers restent sur le stockage Zifek.
        </p>
      </div>

      {error && (
        <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">{error}</p>
      )}
    </div>
  );
}