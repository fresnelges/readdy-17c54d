import { localGet, remoteGet } from '@/lib/appStorage';
import type { NotesState } from '@/pages/client/apps/notes/notesUtils';

// ─────────────────────────────────────────────────────────────
// Sources d'étude partagées (Zifek Notes → Zifek Flashcards / Study AI).
// Les carnets sont d'abord lus sur l'appareil (IndexedDB), puis sur le
// Backend quand ils n'ont jamais été ouverts ici. Cela évite le message
// « Aucune note exploitable » alors que les notes existent ailleurs.
// ─────────────────────────────────────────────────────────────

const NOTES_KEY = 'client_notes_v2';

const EMPTY: NotesState = { notebooks: [], notes: [] };

export async function loadNotesState(userId: number): Promise<NotesState> {
  if (!userId) return EMPTY;
  const localKey = `user::${userId}:${NOTES_KEY}`;
  let local: NotesState | null = null;
  try {
    local = await localGet<NotesState>(localKey);
  } catch {
    local = null;
  }
  const localHasContent = Boolean(local && (local.notebooks?.length || local.notes?.length));
  if (localHasContent) return local as NotesState;

  try {
    const remote = await remoteGet<NotesState>('user', '', NOTES_KEY, userId);
    if (remote && (remote.notebooks?.length || remote.notes?.length)) {
      return {
        notebooks: remote.notebooks || [],
        notes: remote.notes || [],
      };
    }
  } catch {
    /* on retombe sur la version locale */
  }
  return local || EMPTY;
}