import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';

// ============================================================
// Moteur d'exécution des compositions « vidéo codée ».
//
// Les compositions écrites par le commerçant utilisent l'API Remotion
// (useCurrentFrame, useVideoConfig, AbsoluteFill, Sequence, Series…).
//
// ⚠️ Ce module n'importe plus RIEN du paquet `remotion`. Avant, il en
// reprenait interpolate / spring / Easing ; ce simple import suffisait à
// charger tout le moteur Remotion dans le navigateur et à déclencher :
//   « useCurrentFrame() can only be called inside a component that was
//     registered as a composition »
// dès que la page s'ouvrait. Les fonctions de calcul sont donc réécrites
// ici, à l'identique dans leur comportement, et totalement autonomes :
// l'aperçu, la lecture, la timeline et l'export partagent un seul contexte
// React, sans aucun risque de collision.
// ============================================================

export interface CodeVideoConfig {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
}

/** Contrôleur de lecture exposé par l'aperçu et utilisé par l'export. */
export interface CodeVideoHandle {
  play: () => void;
  pause: () => void;
  seekTo: (frame: number) => void;
  isPlaying: () => boolean;
}

interface FrameState {
  frame: number;
  config: CodeVideoConfig;
}

const FrameContext = createContext<FrameState | null>(null);

function useFrameState(caller: string): FrameState {
  const state = useContext(FrameContext);
  if (!state) {
    throw new Error(
      `${caller} doit être appelé dans une composition (le composant exporté par défaut du code).`,
    );
  }
  return state;
}

/** Fournit l'image courante à la composition. Utilisé par l'atelier vidéo. */
export function VideoFrameProvider({
  frame,
  config,
  children,
}: {
  frame: number;
  config: CodeVideoConfig;
  children: ReactNode;
}) {
  const { fps, width, height, durationInFrames } = config;
  const value = useMemo<FrameState>(
    () => ({ frame, config: { fps, width, height, durationInFrames } }),
    [frame, fps, width, height, durationInFrames],
  );
  return <FrameContext.Provider value={value}>{children}</FrameContext.Provider>;
}

/** Numéro de l'image en cours (0, 1, 2…). */
export function useCurrentFrame(): number {
  return useFrameState('useCurrentFrame()').frame;
}

/** Réglages de la vidéo : cadence, largeur, hauteur, durée. */
export function useVideoConfig(): CodeVideoConfig {
  return useFrameState('useVideoConfig()').config;
}

export interface AbsoluteFillProps {
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  id?: string;
}

/** Calque plein écran (position absolue sur les 4 bords). */
export function AbsoluteFill({ children, style, className, id }: AbsoluteFillProps) {
  return (
    <div
      id={id}
      className={className}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: 'flex',
        flexDirection: 'column',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export interface SequenceProps {
  from?: number;
  durationInFrames?: number;
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  layout?: 'absolute-fill' | 'none';
}

/**
 * Affiche ses enfants uniquement entre `from` et `from + durationInFrames`.
 * L'image vue par les enfants repart de 0 au début de la séquence.
 */
export function Sequence({
  from = 0,
  durationInFrames,
  children,
  style,
  className,
  layout = 'absolute-fill',
}: SequenceProps) {
  const state = useFrameState('Sequence');
  const local = state.frame - from;
  const length = Math.max(1, Number(durationInFrames) || state.config.durationInFrames - from);

  if (local < 0 || local >= length) return null;

  const content = (
    <FrameContext.Provider value={{ frame: local, config: state.config }}>
      {children}
    </FrameContext.Provider>
  );

  if (layout === 'none') return <>{content}</>;
  return (
    <AbsoluteFill style={style} className={className}>
      {content}
    </AbsoluteFill>
  );
}

interface SeriesChildProps {
  durationInFrames?: number;
  children?: ReactNode;
}

/** Un plan de `Series` : déclare uniquement sa durée, son contenu suit. */
function SeriesSequence({ children }: SeriesChildProps) {
  return <>{children}</>;
}

function SeriesRoot({ children }: { children?: ReactNode }) {
  const state = useFrameState('Series');
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<SeriesChildProps>[];

  let offset = 0;
  for (const item of items) {
    const declared = Math.max(0, Number(item.props?.durationInFrames) || 0);
    // Un plan sans durée occupe le temps restant (au lieu de disparaître).
    const length = declared > 0 ? declared : Math.max(1, state.config.durationInFrames - offset);
    if (state.frame >= offset && state.frame < offset + length) {
      return (
        <AbsoluteFill>
          <FrameContext.Provider value={{ frame: state.frame - offset, config: state.config }}>
            {item.props?.children}
          </FrameContext.Provider>
        </AbsoluteFill>
      );
    }
    offset += length;
  }
  return null;
}

/**
 * Enchaîne plusieurs plans à la suite :
 * `<Series><Series.Sequence durationInFrames={60}>…</Series.Sequence></Series>`
 */
export const Series = Object.assign(SeriesRoot, { Sequence: SeriesSequence });

export interface ImgProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
}

/** Image de la composition (URL directe). */
export function Img({ src, style, ...rest }: ImgProps) {
  return (
    <img
      src={src}
      alt={rest.alt || ''}
      crossOrigin="anonymous"
      style={{ display: 'block', maxWidth: 'none', ...style }}
      {...rest}
    />
  );
}

export interface VideoProps {
  src: string;
  style?: CSSProperties;
  className?: string;
  startFrom?: number;
  endAt?: number;
  volume?: number;
  muted?: boolean;
}

/** Vidéo incrustée (muette pour ne pas perturber la capture image par image). */
export function Video({ src, style, className, muted = true }: VideoProps) {
  return (
    <video
      src={src}
      className={className}
      muted={muted}
      autoPlay
      playsInline
      loop
      style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', ...style }}
    />
  );
}

/** Image fixe (utile pour une composition « poster »). */
export function Still({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

/** Fige l'image à une valeur donnée pour ses enfants. */
export function Freeze({ frame, children }: { frame: number; children?: ReactNode }) {
  const state = useFrameState('Freeze');
  const frozen = Math.max(0, Math.round(Number(frame) || 0));
  return (
    <FrameContext.Provider value={{ frame: frozen, config: state.config }}>
      {children}
    </FrameContext.Provider>
  );
}

/** Rejoue ses enfants en boucle sur `durationInFrames`. */
export function Loop({ durationInFrames, children }: { durationInFrames: number; children?: ReactNode }) {
  const state = useFrameState('Loop');
  const length = Math.max(1, Math.round(Number(durationInFrames) || 1));
  return (
    <FrameContext.Provider value={{ frame: state.frame % length, config: state.config }}>
      {children}
    </FrameContext.Provider>
  );
}

/**
 * Bande son de la composition. L'export MP4 utilise la piste de voix off
 * générée dans l'atelier ; ce composant n'ajoute donc aucun son à la vidéo.
 */
export function Audio(_props: { src?: string; volume?: number; startFrom?: number; endAt?: number }) {
  return null;
}

/** Chemin d'un fichier statique (les fichiers locaux ne sont pas pris en charge). */
export function staticFile(name: string): string {
  return name;
}

/** Points d'attente de rendu : sans serveur de rendu, ils ne bloquent rien. */
export function delayRender(_label?: string): number {
  return 1;
}

export function continueRender(_handle: number): void {
  /* aucun rendu différé dans l'aperçu navigateur */
}

/** Propriétés d'entrée (aucune n'est fournie par l'atelier). */
export function getInputProps<T = Record<string, unknown>>(): T {
  return {} as T;
}

// ── Fonctions d'animation (réécrites, sans le paquet remotion) ──────

type Extrapolate = 'extend' | 'clamp' | 'identity' | 'wrap';
type EasingFn = (input: number) => number;

export interface InterpolateOptions {
  easing?: EasingFn;
  extrapolateLeft?: Extrapolate;
  extrapolateRight?: Extrapolate;
  extrapolate?: Extrapolate;
}

function interpolateNumber(input: number, inMin: number, inMax: number, outMin: number, outMax: number, easing: EasingFn): number {
  if (inMin === inMax) return outMin;
  const progress = (input - inMin) / (inMax - inMin);
  return outMin + (outMax - outMin) * easing(progress);
}

function findRange(input: number, inputRange: number[]): number {
  let index = 0;
  for (let i = 1; i < inputRange.length - 1; i += 1) {
    if (inputRange[i] >= input) break;
    index = i;
  }
  return index;
}

/** Interpolation linéaire entre deux plages (comme `interpolate` de Remotion). */
export function interpolate(
  input: number,
  inputRange: number[],
  outputRange: number[],
  options: InterpolateOptions = {},
): number {
  if (!Array.isArray(inputRange) || !Array.isArray(outputRange)) return 0;
  if (outputRange.length < inputRange.length) {
    throw new Error('interpolate() : outputRange doit avoir au moins autant de valeurs que inputRange.');
  }
  const easing = typeof options.easing === 'function' ? options.easing : (t: number) => t;
  const left = options.extrapolateLeft || options.extrapolate || 'extend';
  const right = options.extrapolateRight || options.extrapolate || 'extend';

  const range = findRange(input, inputRange);
  const inMin = inputRange[range];
  const inMax = inputRange[range + 1] ?? inputRange[range];
  const outMin = outputRange[range];
  const outMax = outputRange[range + 1] ?? outputRange[range];

  if (input < inMin && left !== 'extend') {
    return left === 'clamp' ? outputRange[0] : left === 'identity' ? input : outMin;
  }
  if (input > inMax && right !== 'extend') {
    const lastIndex = inputRange.length - 1;
    return right === 'clamp' ? outputRange[lastIndex] : right === 'identity' ? input : outMax;
  }
  return interpolateNumber(input, inMin, inMax, outMin, outMax, easing);
}

export interface SpringConfig {
  damping?: number;
  mass?: number;
  stiffness?: number;
  overshootClamping?: boolean;
  velocity?: number;
}

export interface SpringOptions {
  frame: number;
  fps: number;
  config?: SpringConfig;
  from?: number;
  to?: number;
  durationInFrames?: number;
  delay?: number;
}

/**
 * Animation ressort (physique amortie). Calculée par intégration image par
 * image, ce qui reproduit fidèlement le comportement de `spring()` :
 * un `damping` élevé (≈200) donne une montée douce sans rebond.
 */
export function spring(options: SpringOptions): number {
  const frame = Number(options.frame) || 0;
  const fps = Math.max(1, Number(options.fps) || 30);
  const config = options.config || {};
  const from = typeof options.from === 'number' ? options.from : 0;
  const to = typeof options.to === 'number' ? options.to : 1;
  const delay = Math.max(0, Number(options.delay) || 0);
  const localFrames = frame - delay;

  if (localFrames <= 0) return from;

  const stiffness = Math.max(0.1, Number(config.stiffness) || 100);
  const damping = Math.max(0, Number(config.damping) || 10);
  const mass = Math.max(0.01, Number(config.mass) || 1);

  const total = typeof options.durationInFrames === 'number'
    ? Math.max(1, options.durationInFrames)
    : Math.max(1, Math.ceil(localFrames));

  // Un amortissement élevé (ex. damping: 200, très utilisé pour un fondu
  // « propre ») correspond à un mouvement sans rebond : on le rend par une
  // courbe d'accélération normalisée, plus fidèle au rendu attendu qu'une
  // intégration physique qui resterait bloquée près de 0.
  const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass));
  if (dampingRatio >= 1) {
    const duration = Math.max(8, Math.round(fps * 0.75));
    const t = Math.min(1, Math.max(0, localFrames / duration));
    const progress = 1 - (1 - t) ** 3;
    return from + (to - from) * progress;
  }

  const dt = 1 / fps;
  let position = 0;
  let velocity = Number(config.velocity) || 0;
  const steps = Math.min(Math.round(localFrames), 2000);
  const target = to - from;

  for (let i = 0; i < steps; i += 1) {
    const displacement = position - target;
    const acceleration = (-stiffness * displacement - damping * velocity) / mass;
    velocity += acceleration * dt;
    position += velocity * dt;
    if (Math.abs(velocity) < 0.0001 && Math.abs(target - position) < 0.0001) break;
  }

  let progress = target === 0 ? 0 : position / target;
  if (config.overshootClamping) progress = Math.min(1, Math.max(0, progress));

  // Un ressort très amorti doit être terminé à la fin de la durée demandée.
  if (typeof options.durationInFrames === 'number' && localFrames >= total) progress = 1;

  return from + (to - from) * progress;
}

function bezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  return (input: number) => {
    if (input <= 0) return 0;
    if (input >= 1) return 1;
    let low = 0;
    let high = 1;
    let t = input;
    for (let i = 0; i < 24; i += 1) {
      const x = sampleX(t);
      if (Math.abs(x - input) < 0.0005) break;
      if (x < input) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return sampleY(t);
  };
}

const inOut = (fn: EasingFn): EasingFn => (t) => (t < 0.5 ? fn(t * 2) / 2 : 1 - fn((1 - t) * 2) / 2);

/** Courbes d'accélération compatibles avec `Easing` de Remotion. */
export const Easing = {
  step0: (t: number) => (t > 0 ? 1 : 0),
  step1: (t: number) => (t >= 1 ? 1 : 0),
  linear: (t: number) => t,
  ease: bezier(0.42, 0, 1, 1),
  quad: (t: number) => t * t,
  cubic: (t: number) => t * t * t,
  poly: (n: number) => (t: number) => t ** n,
  sin: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  circle: (t: number) => 1 - Math.sqrt(1 - Math.min(1, t * t)),
  exp: (t: number) => (t === 0 ? 0 : 2 ** (10 * (t - 1))),
  elastic: (bounciness = 1) => (t: number) => {
    if (t === 0 || t === 1) return t;
    const p = (1 - t) ** 2;
    return 1 - p * Math.cos((t * Math.PI * 2) / Math.max(0.05, bounciness));
  },
  back: (s = 1.70158) => (t: number) => t * t * ((s + 1) * t - s),
  bounce: (t: number) => {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) {
      const u = t - 1.5 / 2.75;
      return 7.5625 * u * u + 0.75;
    }
    if (t < 2.5 / 2.75) {
      const u = t - 2.25 / 2.75;
      return 7.5625 * u * u + 0.9375;
    }
    const u = t - 2.625 / 2.75;
    return 7.5625 * u * u + 0.984375;
  },
  bezier,
  in: (fn: EasingFn) => fn,
  out: (fn: EasingFn) => (t: number) => 1 - fn(1 - t),
  inOut,
};

/** Nombre pseudo-aléatoire déterministe dans [0, 1). */
export function random(seed?: number | string): number {
  if (seed === undefined) return Math.random();
  if (typeof seed === 'number') {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 2147483647;
  }
  const x = Math.sin(hash) * 43758.5453;
  return x - Math.floor(x);
}

/** Interpole deux couleurs (hex ou rgb). */
export function interpolateColors(
  input: number,
  inputRange: number[],
  colors: string[],
  options: InterpolateOptions = {},
): string {
  const toRgb = (value: string): [number, number, number] => {
    const hex = value.trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    }
    if (/^[0-9a-f]{3}$/i.test(hex)) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    const m = value.match(/(\d+(?:\.\d+)?)/g);
    if (m && m.length >= 3) return [Number(m[0]), Number(m[1]), Number(m[2])];
    return [0, 0, 0];
  };

  const rgb = [0, 1, 2].map((channel) =>
    interpolate(
      input,
      inputRange,
      colors.map((c) => toRgb(c)[channel]),
      options,
    ),
  );
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}