import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZCall — socle de notre PROPRE système de visioconférence WebRTC.
//
// Ce module centralise :
//   • les types de réunion ;
//   • la construction du lien d'invitation unique ;
//   • le bloc-notes de réunion (persisté par participant → « enregistré dans
//     son compte » lorsqu'un utilisateur est connecté) ;
//   • les fichiers partagés d'une réunion (dossier collaboratif accessible à
//     tous les participants).
//
// ⚠️ ARCHITECTURE : le transport média repose sur WebRTC natif (P2P). Pour
// aller plus loin (≥ ~6 participants simultanés, ou LIVES à grande échelle),
// il faudra un serveur média (SFU : LiveKit / mediasoup) — la structure
// (`kind`, salles, notes, fichiers) est déjà posée pour le brancher sans
// réécrire l'application.
// ─────────────────────────────────────────────────────────────

export type ZCallKind = 'meeting' | 'live';

export interface ZCallMeeting {
  id: number;
  user_id: number;
  title: string;
  room_id: string;
  slug: string | null;
  scheduled_at: string | null;
  duration_minutes: number;
  status: 'scheduled' | 'active' | 'ended' | 'cancelled';
  kind?: string | null;
  created_at: string;
}

export interface ZCallNote {
  id: number;
  room_id: string;
  session_key: string;
  user_id: number | null;
  user_name: string | null;
  content: string;
  updated_at: string;
}

export interface ZCallFile {
  id: number;
  room_id: string;
  user_id: number | null;
  user_name: string | null;
  name: string;
  url: string;
  kind: string | null;
  size: number | null;
  created_at: string;
}

const TABLE_NOTES = 'zcall_notes';
const TABLE_FILES = 'zcall_files';

/** Identifiant de session du bloc-notes : utilisateur connecté, sinon appareil. */
export function buildSessionKey(userId: number | null | undefined, browserId: string): string {
  const uid = Number(userId);
  if (Number.isFinite(uid) && uid > 0) return `u${uid}`;
  return `guest-${browserId || 'anon'}`;
}

/** Charge le bloc-notes d'un participant pour une réunion (best-effort). */
export async function loadNote(roomId: string, sessionKey: string): Promise<ZCallNote | null> {
  try {
    const { data } = await supabase
      .from(TABLE_NOTES)
      .select('id, room_id, session_key, user_id, user_name, content, updated_at')
      .eq('room_id', roomId)
      .eq('session_key', sessionKey)
      .maybeSingle();
    return (data as ZCallNote) || null;
  } catch {
    return null;
  }
}

/** Enregistre le bloc-notes (upsert par room + session). Best-effort. */
export async function saveNote(
  roomId: string,
  sessionKey: string,
  payload: { userId: number | null; userName: string | null; content: string },
): Promise<boolean> {
  try {
    const { error } = await supabase.from(TABLE_NOTES).upsert(
      {
        room_id: roomId,
        session_key: sessionKey,
        user_id: payload.userId,
        user_name: payload.userName,
        content: payload.content,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'room_id,session_key' },
    );
    return !error;
  } catch {
    return false;
  }
}

/** Liste les fichiers partagés d'une réunion. */
export async function listRoomFiles(roomId: string): Promise<ZCallFile[]> {
  try {
    const { data } = await supabase
      .from(TABLE_FILES)
      .select('id, room_id, user_id, user_name, name, url, kind, size, created_at')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(200);
    return (data as ZCallFile[]) || [];
  } catch {
    return [];
  }
}

/** Ajoute un fichier au dossier partagé de la réunion. */
export async function addRoomFile(
  roomId: string,
  payload: { userId: number | null; userName: string | null; name: string; url: string; kind: string; size?: number },
): Promise<ZCallFile | null> {
  try {
    const { data, error } = await supabase
      .from(TABLE_FILES)
      .insert({
        room_id: roomId,
        user_id: payload.userId,
        user_name: payload.userName,
        name: payload.name,
        url: payload.url,
        kind: payload.kind,
        size: payload.size ?? null,
      })
      .select('id, room_id, user_id, user_name, name, url, kind, size, created_at')
      .maybeSingle();
    if (error) throw error;
    return (data as ZCallFile) || null;
  } catch {
    return null;
  }
}

/** Supprime un fichier partagé (par son auteur). */
export async function deleteRoomFile(fileId: number): Promise<boolean> {
  try {
    const { error } = await supabase.from(TABLE_FILES).delete().eq('id', fileId);
    return !error;
  } catch {
    return false;
  }
}

/** Construit l'URL d'invitation publique sur le domaine de la boutique. */
export function getMeetingUrl(
  inviteDomain: string,
  meeting: { slug: string | null; room_id: string },
): string {
  const basePath = (typeof __BASE_PATH__ !== 'undefined' ? __BASE_PATH__ : '').replace(/\/$/, '');
  const segment = meeting.slug || meeting.room_id;
  const path = meeting.slug ? 'zcall' : 'call';
  return `${inviteDomain}${basePath}/${path}/${segment}`;
}