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
import {
  Easing as RemotionEasing,
  interpolate as remotionInterpolate,
  interpolateColors as remotionInterpolateColors,
  random as remotionRandom,
  spring as remotionSpring,
} from 'remotion';

// ============================================================
// Moteur d'exécution des compositions « vidéo codée ».
//
// Les compositions écrites par le commerçant utilisent l'API Remotion
// (useCurrentFrame, useVideoConfig, AbsoluteFill, Sequence, Series…).
// Ce module fournit cette API avec SES PROPRES contextes React, branchés
// sur l'image courante pilotée par l'atelier vidéo.
//
// Pourquoi ne pas brancher directement le lecteur de @remotion/player ?
// Parce que les compositions sont compilées à la volée (Babel) et évaluées
// dans le navigateur : elles peuvent alors se retrouver avec une autre
// instance du contexte Remotion, ce qui provoquait l'erreur
// « useCurrentFrame() can only be called inside a component that was
// registered as a composition ». Ici, hooks et rendu partagent le même
// contexte, donc l'aperçu et l'export fonctionnent toujours.
//
// Les fonctions de calcul (interpolate, spring, Easing, random…) restent
// celles du paquet remotion : elles sont pures et ne dépendent d'aucun
// contexte, les animations sont donc identiques.
// ============================================================

export interface CodeVideoConfig {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
}

/**
 * Contrôleur de lecture exposé par l'aperçu et utilisé par l'export.
 * (Même rôle que le lecteur Remotion, avec notre propre contexte.)
 */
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
  /** Conservé pour compatibilité : les séquences sont toujours calées en absolu. */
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

/**
 * Vidéo incrustée. L'image affichée est celle du navigateur : elle est
 * reprise telle quelle dans l'export.
 */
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

/**
 * Points d'attente de rendu : sans serveur de rendu, ils ne bloquent rien.
 * Ils sont fournis pour que les compositions qui les utilisent compilent.
 */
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

/** Alias de `Math.random()` utilisable dans une composition. */
export function rand(seed?: number): number {
  return remotionRandom(seed);
}

export const interpolate = remotionInterpolate;
export const interpolateColors = remotionInterpolateColors;
export const spring = remotionSpring;
export const Easing = RemotionEasing;
export const random = remotionRandom;