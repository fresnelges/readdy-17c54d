import * as React from 'react';
import * as RemotionRuntime from '@/lib/codeVideoRuntime';

// ============================================================
// Vidéo programmatique (code-based video).
//
// L'utilisateur écrit une composition Remotion en TSX/JSX
// (`export default function MaVideo() { ... }`). Le code est compilé
// dans le navigateur (Babel standalone) puis évalué avec un `require`
// restreint à `react` et `remotion` — aucun accès réseau, aucun import
// arbitraire.
// ============================================================

const BABEL_URL = 'https://unpkg.com/@babel/standalone@7/babel.min.js';

interface BabelStandalone {
  transform: (code: string, options: Record<string, unknown>) => { code?: string | null };
}

interface BabelWindow {
  Babel?: BabelStandalone;
}

let babelPromise: Promise<BabelStandalone> | null = null;

function loadBabel(): Promise<BabelStandalone> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('La compilation nécessite un navigateur.'));
  }
  const existing = (window as unknown as BabelWindow).Babel;
  if (existing && typeof existing.transform === 'function') return Promise.resolve(existing);
  if (babelPromise) return babelPromise;

  babelPromise = new Promise<BabelStandalone>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = BABEL_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      const loaded = (window as unknown as BabelWindow).Babel;
      if (loaded && typeof loaded.transform === 'function') resolve(loaded);
      else reject(new Error('Le compilateur JSX n’a pas pu être initialisé.'));
    };
    script.onerror = () => reject(new Error('Impossible de charger le compilateur JSX (vérifiez votre connexion).'));
    document.head.appendChild(script);
  });

  return babelPromise;
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export interface CompiledComposition {
  Component: React.ComponentType<Record<string, unknown>>;
}

/**
 * Compile et évalue une composition Remotion écrite en TSX.
 * Retourne le composant exporté par défaut.
 */
export async function compileComposition(source: string): Promise<CompiledComposition> {
  const code = (source || '').trim();
  if (!code) throw new Error('Le code de la vidéo est vide.');

  const Babel = await loadBabel();

  let transformed = '';
  try {
    const result = Babel.transform(code, {
      filename: 'composition.tsx',
      presets: [
        ['typescript', { allExtensions: true, isTSX: true, allowDeclareFields: true }],
        ['react', { runtime: 'classic', pragma: 'React.createElement', pragmaFrag: 'React.Fragment' }],
      ],
      plugins: ['transform-modules-commonjs'],
      retainLines: false,
      compact: false,
    });
    transformed = result.code || '';
  } catch (error) {
    throw new Error(`Erreur de syntaxe : ${messageOf(error)}`);
  }

  if (!transformed) throw new Error('La compilation n’a produit aucun code.');

  const moduleObject: { exports: Record<string, unknown> } = { exports: {} };
  const requireFn = (name: string): unknown => {
    if (name === 'react') return React;
    if (name === 'remotion') return RemotionRuntime;
    throw new Error(`Import non autorisé : « ${name} ». Seuls « react » et « remotion » sont disponibles.`);
  };

  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func
    const factory = new Function(
      'require',
      'module',
      'exports',
      'React',
      `${transformed}\n//# sourceURL=zifek-composition.tsx`,
    );
    factory(requireFn, moduleObject, moduleObject.exports, React);
  } catch (error) {
    throw new Error(`Erreur à l’exécution du code : ${messageOf(error)}`);
  }

  const exported = moduleObject.exports as Record<string, unknown>;
  const component = exported.default;

  if (typeof component !== 'function' && (typeof component !== 'object' || component === null)) {
    throw new Error('Le code doit exporter un composant : « export default function MaVideo() { … } ».');
  }

  return { Component: component as React.ComponentType<Record<string, unknown>> };
}

/** Gabarit de départ proposé dans l'éditeur. */
export const DEFAULT_COMPOSITION_CODE = `import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Sequence,
  Easing,
} from 'remotion';

// Composition Remotion : un composant React = une vidéo.
// Tout ce qui est affiché ici sera exporté en MP4.
export default function MaVideo() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();

  const fade = interpolate(frame, [0, 25], [0, 1], { extrapolateRight: 'clamp' });
  const rise = spring({ frame, fps, config: { damping: 200 } });
  const zoom = interpolate(frame, [0, durationInFrames], [1, 1.08]);

  const words = ['Pensé', 'Conçu', 'Animé'];

  return (
    <AbsoluteFill style={{ backgroundColor: '#0b0b10', fontFamily: 'Outfit, sans-serif' }}>
      <AbsoluteFill
        style={{
          background: 'radial-gradient(circle at 30% 20%, rgba(226,132,90,0.35), transparent 60%)',
          transform: \`scale(\${zoom})\`,
        }}
      />

      <Sequence from={0} durationInFrames={durationInFrames}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            opacity: fade,
          }}
        >
          <div
            style={{
              padding: '8px 18px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.18)',
              color: '#f5e6da',
              fontSize: 15,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
            }}
          >
            Zifek Studio
          </div>
          <h1
            style={{
              margin: 0,
              color: '#fdf7f1',
              fontSize: Math.round(width * 0.075),
              lineHeight: 1.05,
              letterSpacing: '-0.03em',
              textAlign: 'center',
              transform: \`translateY(\${(1 - rise) * 40}px)\`,
            }}
          >
            Créer une vidéo
            <br />
            <span style={{ color: '#e2845a' }}>avec du code</span>
          </h1>
          <p style={{ color: 'rgba(255,255,255,0.62)', fontSize: Math.round(width * 0.018), margin: 0 }}>
            {words[Math.min(words.length - 1, Math.floor(frame / 30) % words.length)]} frame par frame
          </p>
        </div>
      </Sequence>

      <div
        style={{
          position: 'absolute',
          bottom: 46,
          left: 0,
          right: 0,
          textAlign: 'center',
          color: 'rgba(255,255,255,0.35)',
          fontSize: 14,
          letterSpacing: '0.2em',
        }}
      >
        {Math.round((frame / Math.max(1, durationInFrames - 1)) * 100)}%
      </div>
    </AbsoluteFill>
  );
}
`;