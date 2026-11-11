import { useRef, useState, type ChangeEvent } from 'react';
import JSZip from 'jszip';
import { supabase } from '@/lib/supabase';
import { extractDemoBundle, type ThemeDemoBundle } from '@/lib/themeDemo';

interface AttachDemoModalProps {
  themeId: number;
  themeTitle: string;
  hasDemo: boolean;
  onClose: () => void;
  onSaved: (bundle: ThemeDemoBundle | null) => void;
}

/**
 * Attache (ou retire) la démonstration d'un thème déjà importé.
 * Utile pour les thèmes importés avant la prise en charge du dossier `demo/`.
 */
export default function AttachDemoModal({ themeId, themeTitle, hasDemo, onClose, onSaved }: AttachDemoModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [bundle, setBundle] = useState<ThemeDemoBundle | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('Choisissez un fichier .zip.');
      return;
    }
    setReading(true);
    setError('');
    setBundle(null);
    try {
      const zip = await JSZip.loadAsync(file);
      const extracted = await extractDemoBundle(zip);
      if (!extracted) {
        setError('Aucun dossier « demo/ » exploitable trouvé dans ce ZIP.');
      } else {
        setBundle(extracted);
      }
    } catch {
      setError('Impossible de lire ce fichier ZIP.');
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const save = async (value: ThemeDemoBundle | null) => {
    setSaving(true);
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('sitewebtheme')
        .update({
          demo_files: value,
          demo_entry: value?.entry ?? null,
          demo_updated_at: value ? new Date().toISOString() : null,
        })
        .eq('id', themeId);
      if (updateError) throw new Error(updateError.message);
      onSaved(value);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/30 z-50" onClick={saving ? undefined : onClose} />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md bg-background-50 rounded-lg border border-background-200/70 shadow-xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70">
          <div className="flex items-center gap-2 min-w-0">
            <i className="ri-window-line text-sm text-secondary-500"></i>
            <h3 className="text-sm font-semibold text-foreground-950 truncate">Démo de « {themeTitle} »</h3>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-foreground-500 leading-relaxed">
            Sélectionnez le ZIP d’origine du thème : seul le contenu du dossier <code className="font-mono">demo/</code> sera conservé
            (pages HTML, styles, scripts et images). Les marchands pourront la consulter dans le ThemeStore.
          </p>

          <input ref={inputRef} type="file" accept=".zip" onChange={handleFile} className="hidden" />

          <button
            onClick={() => inputRef.current?.click()}
            disabled={reading || saving}
            className="w-full h-12 rounded-lg border-2 border-dashed border-background-300/60 bg-background-100/50 flex items-center justify-center gap-2 text-xs font-medium text-foreground-600 hover:text-foreground-800 hover:border-foreground-300/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            {reading ? (
              <><i className="ri-loader-4-line animate-spin"></i>Analyse du ZIP…</>
            ) : (
              <><i className="ri-upload-cloud-line"></i>Choisir un fichier .zip</>
            )}
          </button>

          {bundle && (
            <div className="rounded-lg border border-accent-200/60 bg-accent-50/70 px-3 py-2.5">
              <div className="flex items-center gap-2 mb-1">
                <i className="ri-check-line text-accent-600"></i>
                <span className="text-xs font-semibold text-accent-900">Démo prête à être attachée</span>
              </div>
              <p className="text-[11px] text-accent-800 leading-relaxed">
                {bundle.count} fichier(s) · entrée <span className="font-mono">{bundle.entry}</span> ·{' '}
                {(bundle.bytes / 1024).toFixed(0)} Ko
              </p>
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-md bg-red-50 border border-red-100 flex items-start gap-2">
              <i className="ri-error-warning-line text-red-500 text-sm flex-shrink-0 mt-0.5"></i>
              <span className="text-[11px] text-red-700">{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            {hasDemo && (
              <button
                onClick={() => save(null)}
                disabled={saving}
                className="px-3 py-2 rounded-full text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <i className="ri-delete-bin-line mr-1"></i>
                Retirer
              </button>
            )}
            <button
              onClick={onClose}
              disabled={saving}
              className="ml-auto px-4 py-2 rounded-full text-xs font-medium text-foreground-600 hover:text-foreground-900 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40"
            >
              Annuler
            </button>
            <button
              onClick={() => bundle && save(bundle)}
              disabled={!bundle || saving}
              className="px-4 py-2 rounded-full text-xs font-semibold bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? <><i className="ri-loader-4-line animate-spin mr-1"></i>Enregistrement…</> : <><i className="ri-save-line mr-1"></i>Attacher la démo</>}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}