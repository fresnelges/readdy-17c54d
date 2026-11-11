import { CODE_VIDEO_TEMPLATES, type CodeVideoTemplate } from '@/lib/codeVideoTemplates';

interface TemplateGalleryModalProps {
  onSelect: (template: CodeVideoTemplate) => void;
  onClose: () => void;
}

/**
 * Modèles de compositions prêtes à l'emploi.
 * Choisir un modèle charge son code, son format, sa cadence et sa durée,
 * puis propose un texte de voix off déjà rédigé.
 */
export default function TemplateGalleryModal({ onSelect, onClose }: TemplateGalleryModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-background-50 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-background-200/70">
          <div>
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-layout-masonry-line text-accent-500"></i>
              Modèles de compositions
            </h3>
            <p className="text-[11px] text-foreground-500 mt-0.5">
              Un point de départ complet : code, format, durée et texte de voix off.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-background-100 transition-colors cursor-pointer"
          >
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="p-5 space-y-3">
          {CODE_VIDEO_TEMPLATES.map((template) => (
            <div
              key={template.key}
              className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-background-200/70 bg-background-50 hover:border-accent-300 transition-colors"
            >
              <div className="w-11 h-11 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
                <i className={`${template.icon} text-lg`}></i>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm font-semibold text-foreground-900">{template.name}</h4>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-800 font-medium whitespace-nowrap">
                    {template.width}×{template.height}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-500 whitespace-nowrap">
                    {(template.durationInFrames / template.fps).toFixed(1)} s
                  </span>
                </div>
                <p className="text-xs text-foreground-500 leading-relaxed mt-1">{template.description}</p>
              </div>
              <button
                type="button"
                onClick={() => onSelect(template)}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer flex-shrink-0"
              >
                <i className="ri-download-line"></i>
                Utiliser
              </button>
            </div>
          ))}
        </div>

        <div className="px-5 pb-5">
          <div className="px-3 py-2.5 rounded-lg bg-accent-50 border border-accent-200/50">
            <p className="text-[11px] text-accent-800 leading-relaxed flex items-start gap-2">
              <i className="ri-information-line mt-0.5"></i>
              <span>
                Le code du modèle remplace la composition en cours. Enregistrez d&apos;abord votre travail
                si vous voulez le conserver.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}