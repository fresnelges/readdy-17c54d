import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { addRoomFile, deleteRoomFile, listRoomFiles, type ZCallFile } from '@/lib/zcall';
import { uploadMessageAttachment } from '@/lib/messageAttachment';

interface Props {
  roomId: string;
  userId: number | null;
  userName: string;
}

function fileIcon(kind: string | null, name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if ((kind || '').startsWith('image') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'ri-image-line';
  if (ext === 'pdf') return 'ri-file-pdf-2-line';
  if (['doc', 'docx'].includes(ext)) return 'ri-file-word-2-line';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'ri-file-excel-2-line';
  if (['zip', 'rar'].includes(ext)) return 'ri-file-zip-line';
  return 'ri-file-3-line';
}

/**
 * Dossier partagé de la réunion : un espace où chaque participant dépose des
 * fichiers (dossier préparé à l'avance inclus) que tout le monde peut
 * consulter et présenter pendant l'appel.
 */
export default function SharedFilesPanel({ roomId, userId, userName }: Props) {
  const [files, setFiles] = useState<ZCallFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastIdRef = useRef<string>('');

  const refresh = useCallback(async () => {
    const list = await listRoomFiles(roomId);
    const sig = list.map((f) => f.id).join(',');
    if (sig !== lastIdRef.current) {
      lastIdRef.current = sig;
      setFiles(list);
    }
    setLoading(false);
  }, [roomId]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Rafraîchissement en temps réel + repli par sondage régulier.
  useEffect(() => {
    const ch = supabase
      .channel(`zcall-files:${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'zcall_files', filter: `room_id=eq.${roomId}` }, () => { void refresh(); })
      .subscribe();
    const interval = window.setInterval(() => { void refresh(); }, 8000);
    return () => { void supabase.removeChannel(ch); window.clearInterval(interval); };
  }, [roomId, refresh]);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const att = await uploadMessageAttachment(file, userId ?? 0);
      const added = await addRoomFile(roomId, {
        userId,
        userName,
        name: att.name || file.name,
        url: att.url,
        kind: att.type || file.type || 'file',
        size: file.size,
      });
      if (!added) throw new Error('insert-failed');
      await refresh();
    } catch {
      setError('Impossible de partager ce fichier. Réessayez.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const remove = async (f: ZCallFile) => {
    setFiles((prev) => prev.filter((x) => x.id !== f.id));
    await deleteRoomFile(f.id);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <i className="ri-folder-shared-line text-accent-400"></i>
          <span className="text-sm font-semibold text-white">Dossier partagé</span>
        </div>
        <span className="text-[10px] text-white/50">{files.length} fichier{files.length !== 1 ? 's' : ''}</span>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="w-full py-2.5 rounded-lg bg-accent-500 text-white text-sm font-semibold cursor-pointer hover:bg-accent-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <i className={uploading ? 'ri-loader-4-line animate-spin' : 'ri-upload-2-line'}></i>
          {uploading ? 'Envoi…' : 'Partager un fichier'}
        </button>
        <input ref={fileRef} type="file" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
        {error && <p className="text-[11px] text-red-400 mt-2">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5">
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <i className="ri-loader-4-line animate-spin text-xl text-white/40"></i>
          </div>
        ) : files.length === 0 ? (
          <div className="text-center py-10 px-4">
            <i className="ri-folder-open-line text-3xl text-white/20"></i>
            <p className="text-xs text-white/40 mt-2">Aucun fichier partagé pour l&apos;instant.</p>
            <p className="text-[10px] text-white/30 mt-1">Déposez ici les documents à présenter pendant la réunion.</p>
          </div>
        ) : (
          files.map((f) => (
            <div key={f.id} className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors group">
              <span className="w-9 h-9 rounded-md bg-white/10 flex items-center justify-center flex-shrink-0">
                <i className={`${fileIcon(f.kind, f.name)} text-white/80`}></i>
              </span>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0">
                <p className="text-xs font-medium text-white truncate">{f.name}</p>
                <p className="text-[10px] text-white/40 truncate">{f.user_name || 'Participant'}</p>
              </a>
              {userId != null && f.user_id === userId && (
                <button
                  type="button"
                  onClick={() => remove(f)}
                  className="w-7 h-7 flex items-center justify-center rounded-full text-white/40 hover:text-red-400 hover:bg-white/10 cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Retirer"
                >
                  <i className="ri-delete-bin-line text-sm"></i>
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}