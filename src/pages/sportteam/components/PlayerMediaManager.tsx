import { useRef, useState } from 'react';
import { uploadLibraryFile } from '@/hooks/useUpload';
import { addPlayerMedia, deletePlayerMedia, type PlayerMedia } from '@/lib/sportTeamPublic';

interface PlayerMediaManagerProps {
  ownerId: number;
  teamId: number;
  playerId: number;
  media: PlayerMedia[];
  canEdit: boolean;
  onChanged: () => void;
  onSetPhoto?: (url: string) => void;
}

/**
 * Photos & vidéos d'un joueur. Le joueur lui-même (ou le commerce) peut
 * ajouter des fichiers depuis son téléphone ou son ordinateur.
 */
export default function PlayerMediaManager({
  ownerId,
  teamId,
  playerId,
  media,
  canEdit,
  onChanged,
  onSetPhoto,
}: PlayerMediaManagerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const onPick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    setError('');
    setUploading(true);
    try {
      const url = await uploadLibraryFile(file, 'sportteam');
      await addPlayerMedia(ownerId, teamId, playerId, {
        url,
        media_type: isVideo ? 'video' : 'image',
        title: title || file.name.replace(/\.[^.]+$/, ''),
      });
      setTitle('');
      onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Le fichier n'a pas pu être envoyé.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: number) => {
    setDeletingId(id);
    setError('');
    try {
      await deletePlayerMedia(id);
      onChanged();
    } catch {
      setError('La suppression a échoué.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
          <i className="ri-gallery-line text-primary-500"></i>
          Photos & vidéos
        </h2>
        <span className="text-[10px] text-foreground-500">{media.length} fichier(s)</span>
      </div>

      {canEdit && (
        <div className="px-4 py-3 border-b border-background-200/70 bg-background-100/50">
          <p className="text-[11px] text-foreground-600 mb-2">
            Ajoutez une photo ou une vidéo à votre profil (50 Mo max).
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre du fichier (facultatif)"
              maxLength={80}
              className="flex-1 min-w-0 px-3 py-2 box-border rounded-md bg-background-50 border border-background-200/70 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {uploading ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-upload-2-line"></i>}
              Choisir un fichier
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            onChange={(event) => void onPick(event)}
            className="hidden"
          />
          {error && <p className="text-[11px] text-red-600 mt-2">{error}</p>}
        </div>
      )}

      {media.length === 0 ? (
        <p className="px-4 py-8 text-center text-[11px] text-foreground-500">
          Aucune photo ni vidéo pour le moment.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3">
          {media.map((item) => (
            <div key={item.id} className="group relative rounded-lg overflow-hidden bg-background-100 border border-background-200/70">
              {item.media_type === 'video' ? (
                <button
                  type="button"
                  onClick={() => setPreview(item.url)}
                  className="block w-full aspect-[4/3] cursor-pointer"
                >
                  <video src={item.url} className="w-full h-full object-cover object-top pointer-events-none" muted />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-background-50">
                    <i className="ri-play-circle-line text-2xl"></i>
                  </span>
                </button>
              ) : (
                <button type="button" onClick={() => setPreview(item.url)} className="block w-full aspect-[4/3] cursor-pointer">
                  <img src={item.url} alt={item.title || 'Photo du joueur'} className="w-full h-full object-cover object-top" />
                </button>
              )}
              {item.title && (
                <p className="px-2 py-1 text-[10px] text-foreground-700 truncate bg-background-50">{item.title}</p>
              )}
              {canEdit && item.media_type !== 'video' && onSetPhoto && (
                <button
                  type="button"
                  onClick={() => onSetPhoto(item.url)}
                  className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-background-50/90 text-primary-700 flex items-center justify-center cursor-pointer"
                  title="Définir comme photo de profil"
                >
                  <i className="ri-user-star-line text-xs"></i>
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void remove(item.id)}
                  disabled={deletingId === item.id}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-background-50/90 text-red-600 flex items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Supprimer"
                >
                  {deletingId === item.id ? <i className="ri-loader-4-line animate-spin text-[10px]"></i> : <i className="ri-delete-bin-line text-xs"></i>}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80" onClick={() => setPreview(null)}>
          <button
            type="button"
            onClick={() => setPreview(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-background-50/90 text-foreground-900 flex items-center justify-center cursor-pointer"
            title="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
          <div className="max-w-4xl w-full" onClick={(e) => e.stopPropagation()}>
            {/\.(mp4|webm|mov|m4v)(\?|$)/i.test(preview) || media.find((m) => m.url === preview)?.media_type === 'video' ? (
              <video src={preview} controls autoPlay className="w-full max-h-[80vh] rounded-lg bg-black" />
            ) : (
              <img src={preview} alt="Aperçu" className="w-full max-h-[80vh] object-contain rounded-lg" />
            )}
          </div>
        </div>
      )}
    </section>
  );
}