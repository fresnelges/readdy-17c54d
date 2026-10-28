import { useEffect, useRef } from 'react';

interface Props {
  stream: MediaStream | null;
  name: string;
  muted?: boolean;
  isLocal?: boolean;
  /** L'utilisateur a coupé sa caméra → on affiche un avatar. */
  videoOff?: boolean;
  screen?: boolean;
  micOff?: boolean;
}

/**
 * Vignette vidéo d'un participant ZCall. Le flux média est directement
 * rattaché à l'élément <video> (aucun re-rendu inutile).
 */
export default function VideoTile({ stream, name, muted, isLocal, videoOff, screen, micOff }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) {
      // Les navigateurs peuvent bloquer la lecture automatique d'un flux
      // distant (surtout avec le son) : on la relance explicitement.
      const played = el.play();
      if (played && typeof played.catch === 'function') played.catch(() => { /* clic utilisateur requis */ });
    }
  }, [stream]);

  return (
    <div className="relative bg-foreground-950 rounded-xl overflow-hidden aspect-video flex items-center justify-center">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className="w-full h-full object-cover"
        onClick={(e) => {
          const el = e.currentTarget;
          if (el.paused) void el.play().catch(() => {});
        }}
      />
      {videoOff && (
        <div className="absolute inset-0 flex items-center justify-center bg-foreground-950">
          <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center">
            <i className="ri-user-line text-white/70 text-2xl"></i>
          </div>
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2 py-1 rounded-full bg-black/55 backdrop-blur-sm max-w-[85%]">
        {micOff && <i className="ri-mic-off-line text-red-400 text-[11px]"></i>}
        {screen && <i className="ri-computer-line text-white/70 text-[11px]"></i>}
        <span className="text-[11px] text-white font-medium truncate">
          {name}{isLocal ? ' (vous)' : ''}
        </span>
      </div>
    </div>
  );
}