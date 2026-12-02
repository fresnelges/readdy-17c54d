import { useRef, useState } from 'react';
import { uploadMediaFile } from '@/hooks/useUpload';
import type { BlogArticleMedia } from '@/lib/blog';

interface Props {
  value: BlogArticleMedia[];
  onChange: (media: BlogArticleMedia[]) => void;
}

/**
 * Galerie d'un article de blog : photos ET vidéos.
 * L'image de couverture reste gérée séparément ; ici on construit le
 * diaporama complémentaire affiché dans la page de lecture.
 */
export default function BlogMediaEditor({ value, onChange }: Props) {
  const items = Array.isArray(value) ? value : [];
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState('');

  const addItem = (item: BlogArticleMedia) => {
    onChange([...items, item]);
  };

  const removeAt = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const updateCaption = (index: number, caption: string) => {
    onChange(items.map((item, i) => (i === index ? { ...item, caption } : item)));
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const added: BlogArticleMedia[] = [];
      // Envoi séquentiel : plus fiable et la progression reste lisible.
      for (const file of Array.from(files)) {
        const isVideo = file.type.startsWith('video/');
        const isImage = file.type.startsWith('image/');
        if (!isVideo && !isImage) continue;
        const url = await uploadMediaFile(file, 'blog-gallery');
        added.push({ url, type: isVideo ? 'video' : 'image', caption: null });
      }
      if (added.length === 0) {
        setError('Formats acceptés : images et vidéos.');
        return;
      }
      onChange([...items, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le fichier n'a pas pu être envoyé.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const addFromUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      setError('Le lien doit commencer par http:// ou https://');
      return;
    }
    setError('');
    const looksVideo =
      /\.(mp4|webm|ogv|mov|m4v|mkv)$/i.test(url.split('?')[0]) ||
      /youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com/i.test(url);
    addItem({ url, type: looksVideo ? 'video' : 'image', caption: null });
    setUrlInput('');
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <label className="block text-xs font-semibold text-foreground-600">Galerie de l&apos;article</label>
          <p className="text-[10px] text-foreground-400 mt-1">
            Photos et vidéos complémentaires, affichées en diaporama dans la page de lecture.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
          <i className="ri-gallery-line"></i>
          {items.length} média{items.length > 1 ? 's' : ''}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={uploading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
        >
          <i className={uploading ? 'ri-loader-4-line animate-spin' : 'ri-upload-2-line'}></i>
          {uploading ? 'Envoi en cours…' : 'Ajouter des photos / vidéos'}
        </button>

        <div className="flex flex-1 items-center gap-1.5 min-w-0">
          <input
            value={urlInput}
            onChange={(event) => setUrlInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addFromUrl();
              }
            }}
            placeholder="Ou coller un lien (photo ou vidéo)"
            className="flex-1 min-w-0 px-3 py-2 rounded-full border border-background-200/70 bg-background-100 text-[11px] text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
          />
          <button
            type="button"
            onClick={addFromUrl}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
          >
            <i className="ri-add-line"></i>Ajouter
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-red-600">
          <i className="ri-error-warning-line"></i>
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-background-300/70 bg-background-100/60 px-4 py-8 text-center">
          <i className="ri-image-add-line text-2xl text-foreground-300"></i>
          <p className="mt-1.5 text-[11px] text-foreground-500">
            Aucun média pour l&apos;instant. Ajoutez les photos et vidéos qui complètent l&apos;article.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {items.map((item, index) => (
            <div
              key={`${item.url}-${index}`}
              className="relative rounded-lg overflow-hidden border border-background-200/70 bg-background-100"
            >
              <div className="relative w-full h-24 md:h-28 bg-background-950">
                {item.type === 'video' ? (
                  <video
                    src={item.url}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover object-top opacity-90"
                  />
                ) : (
                  <img
                    src={item.url}
                    alt={item.caption || `Média ${index + 1}`}
                    className="w-full h-full object-cover object-top"
                  />
                )}
                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-foreground-950/70 text-background-50 text-[9px] font-semibold">
                  <i className={item.type === 'video' ? 'ri-video-line' : 'ri-image-line'}></i>
                  {item.type === 'video' ? 'Vidéo' : 'Photo'}
                </span>
              </div>

              <div className="p-1.5 space-y-1">
                <input
                  value={String(item.caption || '')}
                  onChange={(event) => updateCaption(index, event.target.value)}
                  placeholder="Légende (optionnel)"
                  maxLength={120}
                  className="w-full px-1.5 py-1 rounded border border-background-200/70 bg-background-50 text-[10px] text-foreground-800 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
                />
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      className="w-6 h-6 rounded flex items-center justify-center text-foreground-500 hover:bg-background-200/70 disabled:opacity-30 cursor-pointer"
                      aria-label="Déplacer à gauche"
                    >
                      <i className="ri-arrow-left-s-line text-xs"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, 1)}
                      disabled={index === items.length - 1}
                      className="w-6 h-6 rounded flex items-center justify-center text-foreground-500 hover:bg-background-200/70 disabled:opacity-30 cursor-pointer"
                      aria-label="Déplacer à droite"
                    >
                      <i className="ri-arrow-right-s-line text-xs"></i>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAt(index)}
                    className="w-6 h-6 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    aria-label="Retirer ce média"
                  >
                    <i className="ri-delete-bin-line text-xs"></i>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}