import { useEffect, useRef, useState } from 'react';
import { loadNote, saveNote } from '@/lib/zcall';

interface Props {
  roomId: string;
  sessionKey: string;
  userId: number | null;
  userName: string;
}

/**
 * Bloc-notes de la réunion. Le contenu est enregistré automatiquement et
 * rattaché au COMPTE de l'utilisateur (ou à son appareil s'il n'est pas
 * connecté) — il reste donc accessible après la réunion.
 */
export default function NotepadPanel({ roomId, sessionKey, userId, userName }: Props) {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadNote(roomId, sessionKey).then((note) => {
      if (cancelled) return;
      setContent(note?.content || '');
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [roomId, sessionKey]);

  const schedule = (value: string) => {
    setContent(value);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      setSaving(true);
      const ok = await saveNote(roomId, sessionKey, { userId, userName, content: value });
      setSaving(false);
      if (ok) setSavedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    }, 700);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <i className="ri-sticky-note-line text-accent-400"></i>
          <span className="text-sm font-semibold text-white">Bloc-notes</span>
        </div>
        <span className="text-[10px] text-white/50">
          {loading ? 'Chargement…' : saving ? 'Enregistrement…' : savedAt ? `Enregistré ${savedAt}` : 'Auto-sauvegarde'}
        </span>
      </div>
      <textarea
        value={content}
        onChange={(e) => schedule(e.target.value)}
        placeholder="Notes privées de la réunion — ordre du jour, décisions, tâches à suivre…"
        className="flex-1 w-full p-4 bg-transparent text-sm text-white/90 placeholder:text-white/30 resize-none focus:outline-none leading-relaxed"
      />
      <div className="px-4 py-2 border-t border-white/10 text-[10px] text-white/40 flex items-center gap-1.5">
        <i className="ri-lock-line"></i>
        Notes rattachées à votre compte — visibles par vous uniquement.
      </div>
    </div>
  );
}