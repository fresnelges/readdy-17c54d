import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import ThemePreviewFrame from '@/components/feature/ThemePreviewFrame';
import { buildThemePreviewDocument } from '@/lib/themePreviewRender';

interface ThemePreviewModalProps {
  themeId: number;
  title: string;
  stylesheet: string;
  onClose: () => void;
}

/**
 * Aperçu public réel d'un thème : assemble header + page d'accueil + footer
 * (et le reste des pages selon le sélecteur) à partir des pages réellement
 * enregistrées en base, dans une iframe isolée.
 */
export default function ThemePreviewModal({ themeId, title, stylesheet, onClose }: ThemePreviewModalProps) {
  const [pages, setPages] = useState<Record<string, string>>({});
  const [homeKey, setHomeKey] = useState<'home' | string>('home');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [pageList, setPageList] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        const { data, error: err } = await supabase
          .from('sitewebthemepage')
          .select('page_key, content')
          .eq('idtheme', themeId);
        if (err) throw new Error(err.message);
        const map: Record<string, string> = {};
        const keys: string[] = [];
        (data || []).forEach((row: { page_key: string; content: string }) => {
          if (row.content && row.content.trim()) {
            map[row.page_key] = row.content;
            keys.push(row.page_key);
          }
        });
        if (active) {
          setPages(map);
          setPageList(keys);
          setHomeKey(map.home !== undefined ? 'home' : (keys[0] || 'home'));
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Erreur de chargement');
      } finally {
        if (active) setLoading(false);
      }
    };
    run();
    return () => { active = false; };
  }, [themeId, reloadKey]);

  const documentHtml = buildThemePreviewDocument({
    stylesheet: stylesheet || '',
    pages,
    homeKey,
    title: `Aperçu — ${title}`,
  });

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-[60]" onClick={onClose} />
      <div className="fixed inset-0 z-[61] flex items-center justify-center p-4">
        <div className="w-full max-w-6xl h-[90vh] bg-background-50 rounded-lg border border-background-200/70 flex flex-col overflow-hidden shadow-xl">
          {/* Header */}
          <div className="flex items-center justify-between px-4 h-12 border-b border-background-200/70 flex-shrink-0 gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <i className="ri-eye-line text-accent-600"></i>
              <span className="text-sm font-semibold text-foreground-900 truncate">
                Aperçu public — {title}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {pageList.length > 0 && (
                <select
                  value={homeKey}
                  onChange={(e) => setHomeKey(e.target.value)}
                  className="h-7 px-2 rounded-md border border-background-200/70 bg-background-50 text-[11px] text-foreground-700 focus:outline-none focus:border-primary-300 cursor-pointer max-w-[160px]"
                  title="Choisir la page à afficher"
                >
                  {pageList.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              )}
              <button
                onClick={() => setReloadKey((k) => k + 1)}
                className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer"
                title="Rafraîchir"
              >
                <i className="ri-refresh-line text-xs text-foreground-500"></i>
              </button>
              <button
                onClick={onClose}
                className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer"
              >
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-hidden bg-background-100">
            {loading ? (
              <div className="h-full flex items-center justify-center">
                <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
              </div>
            ) : error ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center max-w-sm px-4">
                  <i className="ri-error-warning-line text-3xl text-red-500 mb-2 block"></i>
                  <p className="text-sm text-foreground-700 mb-3">{error}</p>
                  <button
                    onClick={() => setReloadKey((k) => k + 1)}
                    className="px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium cursor-pointer hover:bg-foreground-800 transition-colors"
                  >
                    Réessayer
                  </button>
                </div>
              </div>
            ) : pageList.length === 0 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center max-w-sm px-4">
                  <i className="ri-file-list-3-line text-3xl text-foreground-300 mb-2 block"></i>
                  <p className="text-sm text-foreground-600">Ce thème n&apos;a encore aucune page avec du contenu.</p>
                  <p className="text-xs text-foreground-400 mt-1">Génère ou édite le thème puis reviens pour l&apos;aperçu.</p>
                </div>
              </div>
            ) : (
              <ThemePreviewFrame documentHtml={documentHtml} title={`Aperçu — ${title}`} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}