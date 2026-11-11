import { useRef, type KeyboardEvent } from 'react';

interface CodePaneProps {
  code: string;
  onChange: (next: string) => void;
  compiling: boolean;
  error: string;
  stale: boolean;
  onCompile: () => void;
  onInsertTemplate: () => void;
  onShowHelp: () => void;
}

const SNIPPETS: Array<{ label: string; icon: string; code: string }> = [
  {
    label: 'Titre animé',
    icon: 'ri-text',
    code: `import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

export default function MaVideo() {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 30], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: '#111', justifyContent: 'center', alignItems: 'center' }}>
      <h1 style={{ color: '#fff', fontSize: 90, opacity }}>Mon titre</h1>
    </AbsoluteFill>
  );
}`,
  },
  {
    label: 'Fondu + zoom',
    icon: 'ri-zoom-in-line',
    code: `import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

export default function MaVideo() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames], [1, 1.15]);
  return (
    <AbsoluteFill style={{ background: '#0b0b10', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ transform: \`scale(\${scale})\`, color: '#e2845a', fontSize: 80, fontWeight: 700 }}>
        Zoom lent
      </div>
    </AbsoluteFill>
  );
}`,
  },
  {
    label: 'Séquence d’images',
    icon: 'ri-image-line',
    code: `import { AbsoluteFill, Img, Sequence, staticFile } from 'remotion';

const photos = [
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200',
  'https://images.unsplash.com/photo-1493246507139-91e8fad9978e?w=1200',
];

export default function MaVideo() {
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {photos.map((src, index) => (
        <Sequence key={src} from={index * 60} durationInFrames={60}>
          <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}`,
  },
];

export default function CodePane({
  code,
  onChange,
  compiling,
  error,
  stale,
  onCompile,
  onInsertTemplate,
  onShowHelp,
}: CodePaneProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const next = `${code.slice(0, start)}  ${code.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      area.selectionStart = start + 2;
      area.selectionEnd = start + 2;
    });
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-background-200/70 bg-background-100/70">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-600">
            <i className="ri-code-s-slash-line mr-1 text-accent-500"></i>
            composition.tsx
          </span>
          {stale && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent-100 text-accent-800 font-medium whitespace-nowrap">
              à recompiler
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={onShowHelp}
            className="px-2.5 py-1 rounded-full text-[11px] font-medium text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            title="Composants et fonctions Remotion disponibles"
          >
            <i className="ri-question-line mr-1"></i>
            Aide
          </button>
          <button
            type="button"
            onClick={onInsertTemplate}
            className="px-2.5 py-1 rounded-full text-[11px] font-medium text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            title="Remplacer par le gabarit de départ"
          >
            <i className="ri-magic-line mr-1"></i>
            Gabarit
          </button>
        </div>
      </div>

      <textarea
        ref={areaRef}
        value={code}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        spellCheck={false}
        rows={22}
        placeholder="// Écrivez votre composition Remotion…"
        className="w-full px-3 py-2 bg-background-100 text-[12px] leading-relaxed text-foreground-900 placeholder:text-foreground-400 focus:outline-none resize-y font-mono"
        style={{ tabSize: 2 }}
      />

      <div className="px-3 py-2 border-t border-background-200/70 bg-background-50 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {SNIPPETS.map((snippet) => (
            <button
              key={snippet.label}
              type="button"
              onClick={() => onChange(snippet.code)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-medium border border-background-200/70 text-foreground-600 hover:border-accent-300 hover:text-foreground-900 transition-colors cursor-pointer whitespace-nowrap"
              title={`Remplacer le code par : ${snippet.label}`}
            >
              <i className={`${snippet.icon} text-[11px]`}></i>
              {snippet.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCompile}
          disabled={compiling}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-foreground-950 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {compiling ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-play-circle-line"></i>}
          Compiler l’aperçu
        </button>
      </div>

      {error && (
        <div className="px-3 py-2.5 bg-red-50 border-t border-red-200/60 flex items-start gap-2">
          <i className="ri-error-warning-line text-red-500 text-sm mt-0.5 flex-shrink-0"></i>
          <pre className="text-[11px] text-red-700 leading-relaxed whitespace-pre-wrap font-mono m-0">{error}</pre>
        </div>
      )}
    </div>
  );
}