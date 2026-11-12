import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';
import MediaLibraryPicker from '@/components/feature/MediaLibraryPicker';
import { compileComposition, DEFAULT_COMPOSITION_CODE } from '@/lib/remotionCode';
import {
  VIDEO_PRESETS,
  createCodeVideo,
  deleteCodeVideo,
  formatFrameTime,
  listCodeVideos,
  updateCodeVideo,
  type CodeVideoProject,
} from '@/lib/codeVideoProjects';
import type { CodeVideoTemplate } from '@/lib/codeVideoTemplates';
import CodePane from '@/pages/dashboard/apps/content-studio/code-video/components/CodePane';
import CompositionPreview from '@/pages/dashboard/apps/content-studio/code-video/components/CompositionPreview';
import ExportControls from '@/pages/dashboard/apps/content-studio/code-video/components/ExportControls';
import TemplateGalleryModal from '@/pages/dashboard/apps/content-studio/code-video/components/TemplateGalleryModal';
import VoiceOverPanel, { type VoiceOverTrack } from '@/pages/dashboard/apps/content-studio/code-video/components/VoiceOverPanel';
import type { CodeVideoHandle } from '@/lib/codeVideoRuntime';

const DEFAULTS = {
  name: 'Ma vidéo codée',
  width: 1280,
  height: 720,
  fps: 30,
  durationInFrames: 150,
  background: '#0b0b10',
};

const REMOTION_HELP: Array<{ title: string; icon: string; items: string[] }> = [
  {
    title: 'Composants',
    icon: 'ri-layout-masonry-line',
    items: ['AbsoluteFill', 'Sequence', 'Series', 'Img', 'Audio', 'Video', 'Still'],
  },
  {
    title: 'Animation',
    icon: 'ri-play-circle-line',
    items: ['useCurrentFrame()', 'useVideoConfig()', 'interpolate()', 'spring()', 'Easing'],
  },
  {
    title: 'Médias',
    icon: 'ri-image-line',
    items: ['staticFile()', 'random()', 'delayRender() + continueRender()'],
  },
  {
    title: 'Règles',
    icon: 'ri-shield-check-line',
    items: [
      'export default function MaVideo() { … }',
      'Aucun import réseau autre que react / remotion',
      'Les styles doivent être inline (les classes globales ne sont pas garanties)',
    ],
  },
];

export default function CodeVideoPage() {
  const { user } = useAuth();

  const [projects, setProjects] = useState<CodeVideoProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [activeId, setActiveId] = useState<number | null>(null);
  const [name, setName] = useState(DEFAULTS.name);
  const [code, setCode] = useState(DEFAULT_COMPOSITION_CODE);
  const [width, setWidth] = useState(DEFAULTS.width);
  const [height, setHeight] = useState(DEFAULTS.height);
  const [fps, setFps] = useState(DEFAULTS.fps);
  const [durationInFrames, setDurationInFrames] = useState(DEFAULTS.durationInFrames);
  const [background, setBackground] = useState(DEFAULTS.background);

  const [component, setComponent] = useState<ComponentType<Record<string, unknown>> | null>(null);
  const [compiledCode, setCompiledCode] = useState('');
  const [compileError, setCompileError] = useState('');
  const [compiling, setCompiling] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CodeVideoProject | null>(null);

  // Voix off : texte lu par la synthèse vocale, puis piste audio exportée.
  const [voiceScript, setVoiceScript] = useState('');
  const [voiceTrack, setVoiceTrack] = useState<VoiceOverTrack | null>(null);

  const playerRef = useRef<CodeVideoHandle | null>(null);
  const captureRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setLoadError('');
    try {
      const list = await listCodeVideos(user.id);
      setProjects(list);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const runCompile = useCallback(async (source: string, keepOnError = false) => {
    setCompiling(true);
    setCompileError('');
    try {
      const compiled = await compileComposition(source);
      setComponent(compiled.Component);
      setCompiledCode(source);
    } catch (e) {
      // En recompilation automatique, on garde le dernier aperçu valide pour
      // éviter que la vidéo disparaisse à chaque caractère saisi.
      if (!keepOnError) setComponent(null);
      setCompileError(e instanceof Error ? e.message : 'Compilation impossible.');
    } finally {
      setCompiling(false);
    }
  }, []);

  // Premier aperçu : compile le gabarit pour montrer un rendu immédiat.
  useEffect(() => {
    runCompile(DEFAULT_COMPOSITION_CODE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recompilation automatique : l'aperçu suit le code, 1,2 s après la frappe.
  useEffect(() => {
    if (!code.trim() || code === compiledCode) return undefined;
    const timer = window.setTimeout(() => { void runCompile(code, true); }, 1200);
    return () => window.clearTimeout(timer);
  }, [code, compiledCode, runCompile]);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const applyPreset = (presetWidth: number, presetHeight: number) => {
    setWidth(presetWidth);
    setHeight(presetHeight);
  };

  const openProject = (project: CodeVideoProject) => {
    setActiveId(project.id);
    setName(project.name);
    setCode(project.code);
    setWidth(project.width);
    setHeight(project.height);
    setFps(project.fps);
    setDurationInFrames(project.duration_in_frames);
    setBackground(project.background || DEFAULTS.background);
    setVoiceScript(project.voice_script || '');
    setVoiceTrack(null);
    runCompile(project.code);
  };

  const applyTemplate = (template: CodeVideoTemplate) => {
    setShowTemplates(false);
    setName(template.name);
    setCode(template.code);
    setWidth(template.width);
    setHeight(template.height);
    setFps(template.fps);
    setDurationInFrames(template.durationInFrames);
    setBackground(template.background);
    setVoiceScript(template.voiceScript);
    runCompile(template.code);
    flash(`Modèle « ${template.name} » chargé.`);
  };

  const startNew = () => {
    setActiveId(null);
    setVoiceTrack(null);
    setVoiceScript('');
    setName(DEFAULTS.name);
    setCode(DEFAULT_COMPOSITION_CODE);
    setWidth(DEFAULTS.width);
    setHeight(DEFAULTS.height);
    setFps(DEFAULTS.fps);
    setDurationInFrames(DEFAULTS.durationInFrames);
    setBackground(DEFAULTS.background);
    setCompileError('');
    runCompile(DEFAULT_COMPOSITION_CODE);
  };

  const handleSave = async () => {
    if (!user?.id || saving) return;
    setSaving(true);
    const input = { name, code, width, height, fps, durationInFrames, background, voiceScript };
    try {
      if (activeId == null) {
        const created = await createCodeVideo(user.id, input);
        setActiveId(created.id);
        flash('Projet enregistré.');
      } else {
        await updateCodeVideo(activeId, input);
        flash('Modifications enregistrées.');
      }
      await load();
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    try {
      await deleteCodeVideo(pendingDelete.id);
      if (activeId === pendingDelete.id) startNew();
      setPendingDelete(null);
      await load();
      flash('Projet supprimé.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Suppression impossible.');
    }
  };

  const totalSeconds = durationInFrames / Math.max(1, fps);
  const stale = !!component && compiledCode !== code;

  // Remplace l'image produit du modèle « Publicité produit » par un média choisi.
  const applyProductImage = (url: string) => {
    const idx = code.indexOf('const PRODUCT');
    if (idx < 0) {
      flash("Cette composition n'a pas de constante PRODUCT à remplacer.");
      return;
    }
    const semi = code.indexOf(';', idx);
    if (semi < 0) return;
    const next = `${code.slice(0, idx)}const PRODUCT = '${url}'${code.slice(semi)}`;
    setCode(next);
    void runCompile(next);
    flash('Image produit remplacée.');
  };

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-6">
        <div className="min-w-0">
          <Link
            to="/dashboard/content-studio"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-500 hover:text-foreground-800 transition-colors no-underline mb-2"
          >
            <i className="ri-arrow-left-line"></i>
            Content Studio
          </Link>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-code-box-line text-primary-500"></i>
            Vidéo codée (Remotion)
          </h2>
          <p className="text-sm text-foreground-500 mt-1">
            Écrivez une composition React, visualisez-la en direct et exportez-la en MP4 — sans serveur de rendu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="px-4 py-2.5 rounded-full border border-background-200/70 bg-background-50 text-sm font-medium text-foreground-700 whitespace-nowrap hover:border-accent-300 transition-colors cursor-pointer"
          >
            <i className="ri-question-line mr-1.5 text-accent-500"></i>
            Aide Remotion
          </button>
          <button
            type="button"
            onClick={() => setShowTemplates(true)}
            className="px-4 py-2.5 rounded-full border border-accent-300 bg-accent-50 text-sm font-medium text-accent-800 whitespace-nowrap hover:bg-accent-100 transition-colors cursor-pointer"
          >
            <i className="ri-layout-masonry-line mr-1.5"></i>
            Modèles
          </button>
          <button
            type="button"
            onClick={startNew}
            className="px-4 py-2.5 rounded-full border border-background-200/70 bg-background-50 text-sm font-medium text-foreground-700 whitespace-nowrap hover:border-accent-300 transition-colors cursor-pointer"
          >
            <i className="ri-add-line mr-1.5 text-accent-500"></i>
            Nouvelle vidéo
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 rounded-full bg-accent-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <><i className="ri-loader-4-line animate-spin mr-1.5"></i>Enregistrement…</> : <><i className="ri-save-line mr-1.5"></i>Enregistrer</>}
          </button>
        </div>
      </div>

      {notice && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent-50 border border-accent-200/50 text-sm text-accent-800">
          <i className="ri-information-line"></i>
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5">
        {/* Projets */}
        <aside className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-background-200/70 bg-background-100/70">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-600">Mes vidéos</span>
              <span className="text-[10px] text-foreground-400">{projects.length}</span>
            </div>
            <div className="max-h-[320px] overflow-y-auto p-1.5 space-y-1">
              {loading ? (
                <div className="py-6 flex justify-center"><i className="ri-loader-4-line animate-spin text-primary-500"></i></div>
              ) : projects.length === 0 ? (
                <p className="text-[11px] text-foreground-400 px-2 py-4 text-center leading-relaxed">
                  Aucune vidéo enregistrée. Écrivez votre code puis cliquez sur « Enregistrer ».
                </p>
              ) : (
                projects.map((project) => (
                  <div
                    key={project.id}
                    className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-md transition-colors ${
                      activeId === project.id ? 'bg-primary-50' : 'hover:bg-background-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openProject(project)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span className={`block text-xs font-medium truncate ${activeId === project.id ? 'text-primary-800' : 'text-foreground-800'}`}>
                        {project.name}
                      </span>
                      <span className="block text-[10px] text-foreground-400">
                        {project.width}×{project.height} · {formatFrameTime(project.duration_in_frames, project.fps)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(project)}
                      className="w-6 h-6 rounded flex items-center justify-center text-foreground-300 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                      title="Supprimer"
                    >
                      <i className="ri-delete-bin-line text-[11px]"></i>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {loadError && (
            <div className="text-[11px] text-red-600 bg-red-50 border border-red-200/60 rounded-lg px-2.5 py-2">
              {loadError}
            </div>
          )}

          <div className="bg-secondary-50 border border-secondary-200/60 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-secondary-900 mb-1 flex items-center gap-1.5">
              <i className="ri-lightbulb-line"></i>
              Bon à savoir
            </p>
            <p className="text-[11px] text-secondary-800 leading-relaxed">
              Le rendu utilise votre navigateur (FFmpeg.wasm). Comptez environ 0,3 s par image.
              Pour une vidéo de 10 s à 30 i/s, prévoyez 1 à 3 minutes.
            </p>
          </div>
        </aside>

        {/* Atelier */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 min-w-0">
          {/* Colonne gauche : paramètres + code */}
          <div className="space-y-4 min-w-0">
            {code.includes('const PRODUCT') && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-accent-200/60 bg-accent-50/60">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground-800 flex items-center gap-1.5">
                    <i className="ri-image-line text-accent-600"></i>
                    Image produit
                  </p>
                  <p className="text-[11px] text-foreground-500 truncate">Remplacer le visuel du modèle par une image de la médiathèque.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMediaPicker(true)}
                  className="flex-shrink-0 px-3 py-2 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer"
                >
                  <i className="ri-folder-image-line mr-1"></i>
                  Choisir
                </button>
              </div>
            )}
            <div className="bg-background-50 border border-background-200/70 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-semibold text-foreground-500 uppercase tracking-wider mb-1.5">
                    Nom du projet
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div className="flex-shrink-0">
                  <label className="block text-[11px] font-semibold text-foreground-500 uppercase tracking-wider mb-1.5">
                    Format
                  </label>
                  <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-0.5">
                    {VIDEO_PRESETS.map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => applyPreset(preset.width, preset.height)}
                        title={`${preset.label} — ${preset.hint}`}
                        className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          width === preset.width && height === preset.height
                            ? 'bg-background-50 text-foreground-900 shadow-sm'
                            : 'text-foreground-500 hover:text-foreground-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                <div>
                  <label className="block text-[11px] font-medium text-foreground-600 mb-1">Images / s</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={fps}
                    onChange={(e) => setFps(Math.max(1, Math.min(60, Number(e.target.value) || 30)))}
                    className="w-full h-9 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground-600 mb-1">Durée (images)</label>
                  <input
                    type="number"
                    min={1}
                    max={1800}
                    value={durationInFrames}
                    onChange={(e) => setDurationInFrames(Math.max(1, Math.min(1800, Number(e.target.value) || 150)))}
                    className="w-full h-9 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground-600 mb-1">Largeur</label>
                  <input
                    type="number"
                    min={240}
                    max={3840}
                    value={width}
                    onChange={(e) => setWidth(Math.max(240, Math.min(3840, Number(e.target.value) || 1280)))}
                    className="w-full h-9 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-foreground-600 mb-1">Hauteur</label>
                  <input
                    type="number"
                    min={240}
                    max={3840}
                    value={height}
                    onChange={(e) => setHeight(Math.max(240, Math.min(3840, Number(e.target.value) || 720)))}
                    className="w-full h-9 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 mt-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-medium text-foreground-600">Fond</label>
                  <input
                    type="color"
                    value={background}
                    onChange={(e) => setBackground(e.target.value)}
                    className="w-8 h-8 rounded-md border border-background-200/70 bg-transparent p-0.5 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono text-foreground-500">{background}</span>
                </div>
                <span className="text-[11px] text-foreground-500">
                  Durée : <strong className="text-foreground-800">{totalSeconds.toFixed(1)} s</strong>
                </span>
              </div>
            </div>

            <CodePane
              code={code}
              onChange={setCode}
              compiling={compiling}
              error={compileError}
              stale={stale}
              onCompile={() => runCompile(code)}
              onInsertTemplate={() => setCode(DEFAULT_COMPOSITION_CODE)}
              onShowHelp={() => setShowHelp(true)}
            />
          </div>

          {/* Colonne droite : aperçu + export */}
          <div className="space-y-4 min-w-0">
            <div className="bg-background-50 border border-background-200/70 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                  <i className="ri-play-circle-line text-primary-500"></i>
                  Aperçu
                </h4>
                {compiling && (
                  <span className="text-[11px] text-foreground-500 inline-flex items-center gap-1.5">
                    <i className="ri-loader-4-line animate-spin"></i>Compilation…
                  </span>
                )}
              </div>
              <CompositionPreview
                Component={component}
                width={width}
                height={height}
                fps={fps}
                durationInFrames={durationInFrames}
                background={background}
                playerRef={playerRef}
                captureRef={captureRef}
                voiceOverUrl={voiceTrack?.url || null}
              />
            </div>

            <VoiceOverPanel
              script={voiceScript}
              onScriptChange={setVoiceScript}
              track={voiceTrack}
              onTrackChange={setVoiceTrack}
              videoSeconds={totalSeconds}
            />

            <ExportControls
              playerRef={playerRef}
              captureRef={captureRef}
              width={width}
              height={height}
              fps={fps}
              durationInFrames={durationInFrames}
              background={background}
              name={name}
              audio={voiceTrack?.blob || null}
              disabled={!component || compiling}
            />
          </div>
        </div>
      </div>

      {/* Médiathèque — image produit du modèle Publicité produit */}
      {user?.id && (
        <MediaLibraryPicker
          isOpen={showMediaPicker}
          onClose={() => setShowMediaPicker(false)}
          ownerId={getCommerceId(user)}
          multi={false}
          onSelect={(urls) => { if (urls[0]) applyProductImage(urls[0]); }}
        />
      )}

      {/* Modèles */}
      {showTemplates && (
        <TemplateGalleryModal onSelect={applyTemplate} onClose={() => setShowTemplates(false)} />
      )}

      {/* Aide */}
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setShowHelp(false)}>
          <div
            className="bg-background-50 rounded-xl w-full max-w-2xl max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-background-200/70">
              <h3 className="text-sm font-bold text-foreground-950">
                <i className="ri-code-box-line mr-2 text-primary-500"></i>
                API Remotion disponible
              </h3>
              <button onClick={() => setShowHelp(false)} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-background-100 cursor-pointer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {REMOTION_HELP.map((block) => (
                <div key={block.title} className="bg-background-100/60 rounded-lg p-3">
                  <p className="text-xs font-semibold text-foreground-800 mb-2 flex items-center gap-1.5">
                    <i className={`${block.icon} text-accent-500`}></i>
                    {block.title}
                  </p>
                  <ul className="space-y-1">
                    {block.items.map((item) => (
                      <li key={item} className="text-[11px] text-foreground-600 font-mono leading-relaxed">{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5">
              <div className="px-3 py-2.5 rounded-lg bg-accent-50 border border-accent-200/50">
                <p className="text-[11px] text-accent-800 leading-relaxed flex items-start gap-2">
                  <i className="ri-information-line mt-0.5"></i>
                  <span>
                    Le code est compilé localement (Babel) et les imports sont limités à <code className="font-mono">react</code> et{' '}
                    <code className="font-mono">remotion</code>. Pour insérer une image, utilisez une URL directe dans <code className="font-mono">&lt;Img src="…" /&gt;</code>.
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Suppression */}
      {pendingDelete && (
        <>
          <div className="fixed inset-0 bg-black/40 z-[60]" onClick={() => setPendingDelete(null)}></div>
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-full max-w-sm bg-background-50 rounded-2xl border border-background-200/70 p-5">
            <h3 className="text-sm font-bold text-foreground-950 mb-1">Supprimer cette vidéo ?</h3>
            <p className="text-xs text-foreground-500 mb-4 truncate">{pendingDelete.name}</p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPendingDelete(null)}
                className="flex-1 py-2.5 rounded-full border border-background-200/70 text-sm font-medium text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 py-2.5 rounded-full bg-red-500 text-white text-sm font-bold hover:bg-red-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                Supprimer
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}