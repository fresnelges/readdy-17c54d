import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { activateThemeForMerchant } from '@/lib/themeActivation';
import { buildThemePreviewDocument } from '@/lib/themePreviewRender';

// ─────────────────────────────────────────────────────────────
// Thèmes proposés par l'agent IA (Claude / Codex via MCP).
// Ces thèmes sont créés en brouillon : le commerçant peut les
// prévisualiser, puis les activer — ou les ignorer.
// ─────────────────────────────────────────────────────────────

interface AgentTheme {
  id: number;
  titre: string;
  description: string | null;
  version: string | null;
  stylesheet: string | null;
  typetheme: string | null;
  created_at?: string | null;
  idauteur?: number | null;
}

interface ThemePage {
  page_key: string;
  title: string | null;
  content: string | null;
}

const DEVICES = [
  { key: 'desktop', label: 'Bureau', icon: 'ri-computer-line', width: 1280 },
  { key: 'tablet', label: 'Tablette', icon: 'ri-tablet-line', width: 834 },
  { key: 'mobile', label: 'Mobile', icon: 'ri-smartphone-line', width: 420 },
] as const;

const PAGE_LABELS: Record<string, string> = {
  home: 'Accueil',
  shop: 'Boutique',
  products: 'Produits',
  services: 'Services',
  about: 'À propos',
  contact: 'Contact',
  blog: 'Blog',
  booking: 'Réservation',
};

interface Props {
  commerceId: number;
  onActivated?: () => void;
}

export default function AgentThemesPanel({ commerceId, onActivated }: Props) {
  const { user } = useAuth();
  const [themes, setThemes] = useState<AgentTheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [pages, setPages] = useState<Record<string, string>>({});
  const [pageKeys, setPageKeys] = useState<string[]>([]);
  const [activePage, setActivePage] = useState('home');
  const [device, setDevice] = useState<(typeof DEVICES)[number]['key']>('desktop');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!commerceId) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: fetchError } = await supabase
        .from('sitewebtheme')
        .select('id, titre, description, version, stylesheet, typetheme, created_at, idauteur, active, idcommerce')
        .eq('idcommerce', String(commerceId))
        .order('id', { ascending: false })
        .limit(30);
      if (fetchError) throw fetchError;
      const rows = (data || []) as (AgentTheme & { active: number })[];
      // Uniquement les brouillons proposés (non encore activés).
      setThemes(rows.filter((t) => Number(t.active) !== 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les thèmes de l’agent.');
    } finally {
      setLoading(false);
    }
  }, [commerceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const previewTheme = useMemo(
    () => themes.find((t) => t.id === previewId) || null,
    [themes, previewId],
  );

  const openPreview = async (theme: AgentTheme) => {
    setPreviewId(theme.id);
    setPages({});
    setPageKeys([]);
    setActivePage('home');
    setDevice('desktop');
    setError('');
    try {
      const { data, error: pageError } = await supabase
        .from('sitewebthemepage')
        .select('page_key, title, content')
        .eq('idtheme', theme.id)
        .order('id', { ascending: true });
      if (pageError) throw pageError;
      const rows = (data || []) as ThemePage[];
      const map: Record<string, string> = {};
      rows.forEach((row) => {
        if (row.page_key) map[row.page_key] = row.content || '';
      });
      setPages(map);
      const keys = Object.keys(map);
      setPageKeys(keys.length ? keys : ['home']);
      setActivePage(keys.includes('home') ? 'home' : keys[0] || 'home');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger l’aperçu du thème.');
    }
  };

  const previewDocument = useMemo(() => {
    if (!previewTheme) return '';
    try {
      return buildThemePreviewDocument({
        stylesheet: previewTheme.stylesheet || '',
        pages,
        homeKey: activePage,
        title: `Aperçu — ${previewTheme.titre}`,
      });
    } catch {
      return '';
    }
  }, [previewTheme, pages, activePage]);

  const activate = async (theme: AgentTheme) => {
    if (!commerceId) return;
    setBusyId(theme.id);
    setError('');
    try {
      await activateThemeForMerchant(commerceId, {
        id: theme.id,
        titre: theme.titre,
        prix: '0',
      });
      // Le thème doit être marqué actif pour être réellement rendu sur le site.
      const { error: upError } = await supabase
        .from('sitewebtheme')
        .update({ active: 1 })
        .eq('id', theme.id);
      if (upError) throw upError;
      setThemes((prev) => prev.filter((t) => t.id !== theme.id));
      setPreviewId(null);
      setNotice(`Le thème « ${theme.titre} » est maintenant actif sur votre site.`);
      window.setTimeout(() => setNotice(''), 5000);
      onActivated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const activeDevice = DEVICES.find((d) => d.key === device) || DEVICES[0];

  if (loading) {
    return (
      <div className="mb-5 rounded-lg border border-background-200/70 bg-background-50 p-4">
        <div className="flex items-center gap-2 text-xs text-foreground-400">
          <i className="ri-loader-4-line animate-spin"></i>
          Recherche des thèmes proposés par votre agent…
        </div>
      </div>
    );
  }

  if (themes.length === 0 && !error) return null;

  return (
    <section className="mb-5 rounded-lg border border-accent-200/70 bg-accent-50/40 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-accent-200/60">
        <span className="w-7 h-7 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-sparkling-2-line text-sm"></i>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold font-heading text-foreground-950">
            Thèmes proposés par votre agent IA
          </h3>
          <p className="text-[11px] text-foreground-500">
            Vérifiez le rendu avant d’activer. Rien n’est publié tant que vous n’avez pas validé.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="w-7 h-7 rounded-full bg-background-50 text-foreground-600 flex items-center justify-center cursor-pointer hover:bg-background-100 flex-shrink-0"
          title="Actualiser"
        >
          <i className="ri-refresh-line text-xs"></i>
        </button>
      </div>

      {notice && (
        <div className="mx-4 mt-3 flex items-center gap-2 px-3 py-2 rounded-md bg-accent-100 border border-accent-200 text-[11px] text-accent-900">
          <i className="ri-checkbox-circle-line"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}
      {error && (
        <div className="mx-4 mt-3 flex items-center gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-4">
        {themes.map((theme) => (
            <div key={theme.id} className="rounded-lg border border-background-200/70 bg-background-50 p-3 flex flex-col">
              <div className="flex items-start gap-2">
                <span className="w-6 h-6 rounded-md bg-secondary-100 text-secondary-800 flex items-center justify-center flex-shrink-0">
                  <i className="ri-window-line text-[11px]"></i>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-foreground-900 truncate">{theme.titre}</p>
                  <p className="text-[10px] text-foreground-400">
                    Version {theme.version || '1.0.0'} · brouillon
                  </p>
                </div>
              </div>
              {theme.description && (
                <p className="text-[10px] text-foreground-500 mt-1.5 line-clamp-2">{theme.description}</p>
              )}
              <div className="flex items-center gap-1.5 mt-2.5">
                <button
                  type="button"
                  onClick={() => void openPreview(theme)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[10px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                >
                  <i className="ri-eye-line"></i>
                  Prévisualiser
                </button>
                <button
                  type="button"
                  onClick={() => void activate(theme)}
                  disabled={busyId === theme.id}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full bg-primary-500 text-background-50 text-[10px] font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
                >
                  {busyId === theme.id ? (
                    <i className="ri-loader-4-line animate-spin"></i>
                  ) : (
                    <i className="ri-check-line"></i>
                  )}
                  Activer
                </button>
              </div>
            </div>
        ))}
      </div>

      {previewTheme && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-3 sm:p-5">
          <div
            className="absolute inset-0 bg-foreground-950/55"
            onClick={() => setPreviewId(null)}
            aria-hidden="true"
          ></div>
          <div className="relative w-full max-w-5xl bg-background-50 rounded-xl border border-background-200/70 overflow-hidden max-h-[94dvh] flex flex-col">
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-background-200/70 flex-shrink-0">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold font-heading text-foreground-950 truncate">
                  {previewTheme.titre}
                </h3>
                <p className="text-[10px] text-foreground-400">
                  Aperçu du thème de l’agent · {user?.nomcommerce || 'votre boutique'}
                </p>
              </div>
              <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-0.5">
                {DEVICES.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDevice(d.key)}
                    title={d.label}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      device === d.key ? 'bg-background-50 text-foreground-900' : 'text-foreground-400 hover:text-foreground-700'
                    }`}
                  >
                    <i className={`${d.icon} text-[13px]`}></i>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPreviewId(null)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer flex-shrink-0"
                aria-label="Fermer l’aperçu"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            {pageKeys.length > 1 && (
              <div className="flex items-center gap-1 px-3 py-2 border-b border-background-200/70 overflow-x-auto flex-shrink-0">
                {pageKeys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivePage(key)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      activePage === key
                        ? 'bg-foreground-950 text-background-50'
                        : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                    }`}
                  >
                    {PAGE_LABELS[key] || key}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 bg-background-200/40 overflow-auto p-3">
              {previewDocument ? (
                <div
                  className="mx-auto bg-white rounded-md overflow-hidden border border-background-300/50"
                  style={{ maxWidth: activeDevice.width, width: '100%' }}
                >
                  <iframe
                    title={`Aperçu ${previewTheme.titre}`}
                    srcDoc={previewDocument}
                    sandbox=""
                    className="w-full border-0 bg-white"
                    style={{ height: '62dvh' }}
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-64 text-foreground-400">
                  <i className="ri-file-warning-line text-2xl mb-2"></i>
                  <p className="text-xs">Ce thème ne contient pas encore de page à afficher.</p>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-2.5 border-t border-background-200/70 flex-shrink-0">
              <p className="text-[10px] text-foreground-400">
                Aperçu fidèle : les balises Zifek sont remplacées par des exemples.
              </p>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  className="px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => void activate(previewTheme)}
                  disabled={busyId === previewTheme.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
                >
                  {busyId === previewTheme.id ? (
                    <i className="ri-loader-4-line animate-spin"></i>
                  ) : (
                    <i className="ri-check-line"></i>
                  )}
                  Activer ce thème
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}