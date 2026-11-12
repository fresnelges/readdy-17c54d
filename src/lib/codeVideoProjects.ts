import { supabase } from '@/lib/supabase';

// ============================================================
// Projets « vidéo codée » (compositions Remotion).
// Chaque projet conserve le code de la composition et ses paramètres
// de rendu, pour être retrouvé et réexporté plus tard.
// ============================================================

export interface CodeVideoProject {
  id: number;
  owner_id: number | null;
  name: string;
  code: string;
  width: number;
  height: number;
  fps: number;
  duration_in_frames: number;
  background: string | null;
  voice_script?: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CodeVideoInput {
  name: string;
  code: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  voiceScript?: string;
}

const TABLE = 'content_code_videos';

export async function listCodeVideos(ownerId: string | number): Promise<CodeVideoProject[]> {
  const numericOwner = Number(ownerId);
  if (!Number.isFinite(numericOwner)) return [];
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('owner_id', numericOwner)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as CodeVideoProject[];
}

export async function createCodeVideo(ownerId: string | number, input: CodeVideoInput): Promise<CodeVideoProject> {
  const numericOwner = Number(ownerId);
  if (!Number.isFinite(numericOwner)) throw new Error('Compte utilisateur introuvable.');
  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      owner_id: numericOwner,
      name: input.name.trim() || 'Vidéo code',
      code: input.code,
      width: input.width,
      height: input.height,
      fps: input.fps,
      duration_in_frames: input.durationInFrames,
      background: input.background,
      voice_script: input.voiceScript ?? '',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CodeVideoProject;
}

export async function updateCodeVideo(id: number, input: CodeVideoInput): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({
      name: input.name.trim() || 'Vidéo code',
      code: input.code,
      width: input.width,
      height: input.height,
      fps: input.fps,
      duration_in_frames: input.durationInFrames,
      background: input.background,
      voice_script: input.voiceScript ?? '',
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteCodeVideo(id: number): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export interface VideoPreset {
  key: string;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export const VIDEO_PRESETS: VideoPreset[] = [
  { key: 'landscape', label: '16:9', hint: 'YouTube, site web', width: 1280, height: 720 },
  { key: 'square', label: '1:1', hint: 'Fil d’actualité', width: 1080, height: 1080 },
  { key: 'portrait', label: '9:16', hint: 'Reels, TikTok, Shorts', width: 1080, height: 1920 },
  { key: 'story', label: '4:5', hint: 'Instagram portrait', width: 1080, height: 1350 },
];

export function formatFrameTime(frame: number, fps: number): string {
  const safeFps = fps > 0 ? fps : 30;
  const seconds = frame / safeFps;
  const mm = Math.floor(seconds / 60);
  const ss = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}