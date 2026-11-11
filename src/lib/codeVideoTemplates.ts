// ============================================================
// Modèles de compositions Remotion prêts à l'emploi.
// Chaque modèle fournit un code complet, son format, sa cadence et
// sa durée, afin d'être chargé en un clic dans l'atelier vidéo codée.
// ============================================================

export interface CodeVideoTemplate {
  key: string;
  name: string;
  description: string;
  icon: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  /** Texte de voix off suggéré (peut être modifié avant génération). */
  voiceScript: string;
  code: string;
}

const PRODUCT_AD = `import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

// Publicité produit — 16:9.
// Remplacez PRODUCT, le titre et le prix par les vôtres.
const PRODUCT =
  'https://readdy.ai/api/search-image?query=Minimalist%20skincare%20bottle%20on%20a%20warm%20beige%20podium%2C%20soft%20studio%20lighting%2C%20premium%20product%20photography%2C%20clean%20neutral%20background%2C%20editorial%20composition&width=1000&height=1200&seq=code-video-product-ad&orientation=portrait';

export default function PubliciteProduit() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enter = spring({ frame, fps, config: { damping: 200 } });
  const titleIn = interpolate(frame, [18, 46], [0, 1], { extrapolateRight: 'clamp' });
  const priceIn = interpolate(frame, [52, 82], [0, 1], { extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, durationInFrames], [1.08, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: '#f7f1ea', fontFamily: 'Outfit, sans-serif' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 72% 22%, #ffffff, #efe3d6 72%)' }} />

      <div
        style={{
          position: 'absolute',
          left: 64,
          top: 0,
          bottom: 0,
          width: 540,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <div
          style={{
            alignSelf: 'flex-start',
            padding: '7px 16px',
            borderRadius: 999,
            background: '#1f1a16',
            color: '#f7f1ea',
            fontSize: 14,
            letterSpacing: '0.2em',
            textTransform: 'uppercase',
            opacity: enter,
            transform: 'translateY(' + (1 - enter) * 18 + 'px)',
          }}
        >
          Nouveau
        </div>

        <h1
          style={{
            margin: 0,
            fontSize: 72,
            lineHeight: 1.03,
            letterSpacing: '-0.03em',
            color: '#221b15',
          }}
        >
          Votre produit
          <br />
          <span style={{ color: '#c2694a' }}>mis en valeur</span>
        </h1>

        <p
          style={{
            margin: 0,
            maxWidth: 430,
            fontSize: 20,
            lineHeight: 1.55,
            color: '#6b5c4d',
            opacity: titleIn,
          }}
        >
          Composition prête à l'emploi : remplacez l'image, le titre et le prix.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: priceIn }}>
          <span style={{ fontSize: 34, fontWeight: 700, color: '#221b15' }}>249 MAD</span>
          <span style={{ fontSize: 16, color: '#8a7a68', textDecoration: 'line-through' }}>349 MAD</span>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          right: 44,
          top: 58,
          bottom: 58,
          width: 610,
          borderRadius: 30,
          overflow: 'hidden',
          transform: 'scale(' + zoom + ')',
        }}
      >
        <Img src={PRODUCT} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    </AbsoluteFill>
  );
}
`;

const VERTICAL_STORY = `import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

// Story verticale 9:16 — trois plans enchaînés de 2 s.
const SHOTS = [
  {
    src: 'https://readdy.ai/api/search-image?query=Warm%20minimal%20interior%20with%20linen%20textiles%20and%20morning%20light%2C%20editorial%20lifestyle%20photography%2C%20soft%20beige%20tones&width=1080&height=1920&seq=code-video-story-1&orientation=portrait',
    title: 'Matin calme',
  },
  {
    src: 'https://readdy.ai/api/search-image?query=Hands%20holding%20a%20ceramic%20cup%20on%20a%20wooden%20table%2C%20soft%20natural%20light%2C%20warm%20minimal%20lifestyle%20photography&width=1080&height=1920&seq=code-video-story-2&orientation=portrait',
    title: 'Rituel',
  },
  {
    src: 'https://readdy.ai/api/search-image?query=Sunlit%20bedroom%20corner%20with%20plants%20and%20neutral%20linen%2C%20calm%20warm%20editorial%20interior%20photography&width=1080&height=1920&seq=code-video-story-3&orientation=portrait',
    title: 'Évasion',
  },
];

function Shot({ src, title }: { src: string; title: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scale = interpolate(frame, [0, 60], [1.14, 1], { extrapolateRight: 'clamp' });
  const rise = spring({ frame, fps, config: { damping: 200 } });

  return (
    <AbsoluteFill style={{ backgroundColor: '#12100e' }}>
      <AbsoluteFill style={{ transform: 'scale(' + scale + ')' }}>
        <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background: 'linear-gradient(to top, rgba(10,8,6,0.78), rgba(10,8,6,0.12) 55%, rgba(10,8,6,0.28))',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 64,
          bottom: 150,
          transform: 'translateY(' + (1 - rise) * 46 + 'px)',
          opacity: rise,
        }}
      >
        <div
          style={{
            fontSize: 15,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.72)',
            marginBottom: 14,
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          Zifek Studio
        </div>
        <div
          style={{
            fontSize: 96,
            lineHeight: 1,
            letterSpacing: '-0.03em',
            color: '#fdf7f1',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          {title}
        </div>
      </div>
    </AbsoluteFill>
  );
}

export default function StoryVerticale() {
  const { durationInFrames } = useVideoConfig();
  const perShot = Math.max(1, Math.round(durationInFrames / SHOTS.length));

  return (
    <AbsoluteFill style={{ backgroundColor: '#12100e' }}>
      {SHOTS.map((shot, index) => (
        <Sequence key={shot.title} from={index * perShot} durationInFrames={perShot}>
          <Shot src={shot.src} title={shot.title} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
`;

const ANIMATED_INTRO = `import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

// Générique animé — 16:9, lettres qui montent puis signature.
const LETTERS = ['Z', 'I', 'F', 'E', 'K'];

export default function GeneriqueAnime() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sweep = interpolate(frame, [0, 100], [-40, 140], { extrapolateRight: 'clamp' });
  const tagline = interpolate(frame, [55, 90], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0b0a', overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          background:
            'conic-gradient(from 210deg at 50% 50%, rgba(194,105,74,0.35), rgba(12,11,10,0) 45%, rgba(226,132,90,0.22), rgba(12,11,10,0))',
        }}
      />

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          {LETTERS.map((letter, index) => {
            const delay = index * 4;
            const rise = spring({
              frame: frame - delay,
              fps,
              config: { damping: 200 },
            });
            return (
              <span
                key={letter + index}
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: 168,
                  fontWeight: 700,
                  letterSpacing: '-0.05em',
                  color: index === 2 ? '#e2845a' : '#f8f2ec',
                  opacity: rise,
                  transform: 'translateY(' + (1 - rise) * 90 + 'px)',
                }}
              >
                {letter}
              </span>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 24,
            fontSize: 20,
            letterSpacing: '0.42em',
            textTransform: 'uppercase',
            color: 'rgba(248,242,236,0.62)',
            fontFamily: 'Outfit, sans-serif',
            opacity: tagline,
            transform: 'translateY(' + (1 - tagline) * 16 + 'px)',
          }}
        >
          Studio créatif
        </div>
      </AbsoluteFill>

      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: sweep + '%',
          width: 220,
          background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.07), rgba(255,255,255,0))',
          transform: 'skewX(-14deg)',
        }}
      />
    </AbsoluteFill>
  );
}
`;

export const CODE_VIDEO_TEMPLATES: CodeVideoTemplate[] = [
  {
    key: 'product-ad',
    name: 'Publicité produit',
    description: 'Visuel produit, titre, prix barré et zoom lent. Idéal pour une fiche produit ou une promotion.',
    icon: 'ri-shopping-bag-3-line',
    width: 1280,
    height: 720,
    fps: 30,
    durationInFrames: 240,
    background: '#f7f1ea',
    voiceScript:
      'Découvrez notre nouvelle collection. Un design épuré, des matières durables, et un prix de lancement à deux cent quarante-neuf dirhams.',
    code: PRODUCT_AD,
  },
  {
    key: 'vertical-story',
    name: 'Story verticale',
    description: 'Trois plans plein écran enchaînés, format 9:16 pour Reels, TikTok et Shorts.',
    icon: 'ri-smartphone-line',
    width: 1080,
    height: 1920,
    fps: 30,
    durationInFrames: 150,
    background: '#12100e',
    voiceScript:
      'Un matin calme, un rituel simple, une vraie évasion. Retrouvez notre univers dès maintenant.',
    code: VERTICAL_STORY,
  },
  {
    key: 'animated-intro',
    name: 'Générique animé',
    description: 'Apparition lettre par lettre avec balayage lumineux, pour ouvrir une vidéo ou une chaîne.',
    icon: 'ri-flashlight-line',
    width: 1280,
    height: 720,
    fps: 30,
    durationInFrames: 120,
    background: '#0c0b0a',
    voiceScript: 'Zifek. Le studio créatif qui donne vie à vos idées.',
    code: ANIMATED_INTRO,
  },
];

export function findTemplate(key: string): CodeVideoTemplate | null {
  return CODE_VIDEO_TEMPLATES.find((template) => template.key === key) || null;
}