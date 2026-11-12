import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';
import { parseMediaList } from '@/lib/marketplaceCatalog';

interface PortfolioItem {
  id: number;
  titre: string;
  description: string | null;
  detailssup: string | null;
  product_image: string | null;
  images: string | null;
  video: string | null;
  prix: number | null;
  tags: string | null;
  ville: string | null;
  pays: string | null;
  categorie_id: number | null;
  slug: string | null;
  created_at: string;
  taille: number | null;
}

interface PortfolioCategory {
  id: number;
  nom: string;
}

const TAG_REFERENCE = [
  { tag: '{{portfolio}}', label: 'Grille de vos réalisations (site public) — chaque carte ouvre sa fiche' },
  { tag: '{{stat_portfolio}}', label: 'Nombre de réalisations (compteur, ex. 24)' },
  { tag: '{{stat_projects}}', label: 'Nombre de projets GestionPro (compteur)' },
];

export default function PortfolioDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [item, setItem] = useState<PortfolioItem | null>(null);
  const [categories, setCategories] = useState<PortfolioCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState<string | null>(null);

  const numericId = Number(id);

  const load = useCallback(async () => {
    if (!Number.isFinite(numericId) || numericId <= 0) {
      setError('Projet introuvable.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const commerceId = getCommerceId(user);
      let query = supabase.from('portfolio').select('*').eq('id', numericId);
      if (commerceId) query = query.eq('idcommerce', commerceId);
      const { data, error: fetchError } = await query.maybeSingle();
      if (fetchError) throw fetchError;
      if (!data) {
        setError('Ce projet n’existe pas ou ne vous appartient pas.');
        return;
      }
      const row = data as PortfolioItem;
      setItem(row);

      if (commerceId) {
        const { data: cats } = await supabase
          .from('categorieservices')
          .select('id, nom')
          .eq('idcommerce', commerceId);
        setCategories((cats || []) as PortfolioCategory[]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du projet.');
    } finally {
      setLoading(false);
    }
  }, [numericId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const gallery = useMemo(() => parseMediaList(item?.images), [item]);
  const tagList = useMemo(
    () => (item?.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
    [item],
  );
  const categoryName = useMemo(
    () => (item?.categorie_id ? categories.find((c) => c.id === item.categorie_id)?.nom || '' : ''),
    [item, categories],
  );
  const publicPath = `/portfolio/${item?.id ?? ''}`;

  const copy = (value: string) => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(value);
      setTimeout(() => setCopied(null), 2000);
    }).catch(() => {});
  };

  if (loading) {
    return (
      <div className="p-4 md:p-6 flex items-center justify-center py-20">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="p-4 md:p-6">
        <div className="flex items-center gap-3 mb-6 flex-wrap">
          <button
            onClick={() => navigate('/dashboard/services/portfolio')}
            className="px-4 py-2.5 bg-background-50 border border-background-200/70 text-foreground-600 rounded-full text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
          >
            <i className="ri-arrow-left-line mr-1"></i> Portfolio
          </button>
        </div>
        <div className="flex flex-col items-center justify-center py-20 bg-background-50 border border-background-200/70 rounded-lg">
          <i className="ri-error-warning-line text-3xl text-foreground-400 mb-3"></i>
          <p className="text-sm text-foreground-600 mb-3 text-center max-w-md px-4">{error || 'Projet introuvable.'}</p>
          <button onClick={() => void load()} className="px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm font-medium cursor-pointer hover:bg-primary-600 transition-colors">
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6">
      {/* Sub nav */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <button
          onClick={() => navigate('/dashboard/services/portfolio')}
          className="px-4 py-2.5 bg-background-50 border border-background-200/70 text-foreground-600 rounded-full text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
        >
          <i className="ri-arrow-left-line mr-1"></i> Portfolio
        </button>
        <div className="h-6 w-px bg-background-200/70 hidden sm:block"></div>
        <span className="text-sm font-bold text-foreground-950">Détails du projet</span>
        <div className="ml-auto flex items-center gap-2">
          <a
            href={`${typeof window !== 'undefined' ? window.location.origin : ''}${publicPath}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-secondary-100 text-secondary-900 text-sm font-medium whitespace-nowrap hover:bg-secondary-200/70 transition-colors"
          >
            <i className="ri-external-link-line"></i>
            Voir la fiche publique
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-5 items-start">
        {/* Détails */}
        <div className="min-w-0 space-y-5">
          <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="relative w-full aspect-[16/9] bg-background-100">
              <img
                src={item.product_image || 'https://readdy.ai/api/search-image?query=Minimalist%20neutral%20gradient%20surface%20placeholder%20with%20soft%20light%20and%20clean%20professional%20editorial%20style&width=1200&height=700&seq=portfolio-detail-dashboard&orientation=landscape'}
                alt={item.titre}
                title={item.titre}
                className="w-full h-full object-cover cursor-zoom-in"
                onClick={() => setFullscreen(item.product_image)}
              />
            </div>
            <div className="p-5">
              {categoryName && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold mb-2">
                  <i className="ri-price-tag-3-line text-[10px]"></i>
                  {categoryName}
                </span>
              )}
              <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950">{item.titre}</h2>
              {item.description && <p className="text-sm text-foreground-600 mt-2 leading-relaxed">{item.description}</p>}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
                <div className="bg-background-100/70 rounded-lg p-3">
                  <dt className="text-[11px] text-foreground-400 uppercase tracking-wide">Budget</dt>
                  <dd className="text-sm font-semibold text-primary-600 mt-0.5">
                    {Number(item.prix || 0) > 0 ? `${Number(item.prix).toLocaleString('fr-FR')} ${user?.monaie || 'MAD'}` : 'Non renseigné'}
                  </dd>
                </div>
                <div className="bg-background-100/70 rounded-lg p-3">
                  <dt className="text-[11px] text-foreground-400 uppercase tracking-wide">Localisation</dt>
                  <dd className="text-sm font-medium text-foreground-800 mt-0.5">
                    {[item.ville, item.pays].filter(Boolean).join(', ') || 'Non renseignée'}
                  </dd>
                </div>
                <div className="bg-background-100/70 rounded-lg p-3">
                  <dt className="text-[11px] text-foreground-400 uppercase tracking-wide">Créé le</dt>
                  <dd className="text-sm font-medium text-foreground-800 mt-0.5">
                    {new Date(item.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </dd>
                </div>
                <div className="bg-background-100/70 rounded-lg p-3">
                  <dt className="text-[11px] text-foreground-400 uppercase tracking-wide">Identifiant public</dt>
                  <dd className="text-sm font-medium text-foreground-800 mt-0.5 font-mono">#{item.id}</dd>
                </div>
              </dl>

              {tagList.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {tagList.map((tag) => (
                    <span key={tag} className="px-2 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[11px]">#{tag}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {item.detailssup && (
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <h3 className="text-sm font-bold text-foreground-950 mb-2 flex items-center gap-2">
                <i className="ri-article-line text-primary-600"></i>Détails supplémentaires
              </h3>
              <p className="text-sm text-foreground-700 leading-relaxed whitespace-pre-wrap">{item.detailssup}</p>
            </div>
          )}

          {gallery.length > 0 && (
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <h3 className="text-sm font-bold text-foreground-950 mb-3 flex items-center gap-2">
                <i className="ri-image-2-line text-accent-600"></i>Galerie ({gallery.length})
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {gallery.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setFullscreen(url)}
                    className="aspect-square rounded-lg overflow-hidden bg-background-100 border border-background-200/70 hover:border-primary-300 transition-colors cursor-pointer"
                  >
                    <img src={url} alt={item.titre} title={item.titre} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {item.video && (
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <h3 className="text-sm font-bold text-foreground-950 mb-3 flex items-center gap-2">
                <i className="ri-play-circle-line text-secondary-600"></i>Vidéo du projet
              </h3>
              <video src={item.video} controls className="w-full rounded-lg bg-black aspect-video" />
            </div>
          )}
        </div>

        {/* Code tags */}
        <aside className="min-w-0 space-y-4">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-code-s-slash-line text-primary-600"></i>Code tags
            </h3>
            <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
              Balises utilisables dans vos thèmes et pages pour afficher les réalisations.
              Cliquez pour copier. Option possible : <code className="font-mono text-[11px]">{'{{stat_portfolio suffix="+"}}'}</code>
            </p>

            <ul className="mt-3 divide-y divide-background-200/70">
              {TAG_REFERENCE.map((ref) => (
                <li key={ref.tag} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => copy(ref.tag)}
                    className="w-full flex items-center justify-between gap-2 text-left group cursor-pointer"
                  >
                    <code className="text-[12px] font-mono text-primary-700 bg-primary-50 px-2 py-1 rounded-md truncate">
                      {ref.tag}
                    </code>
                    <span className={`text-[11px] font-semibold whitespace-nowrap flex items-center gap-1 ${copied === ref.tag ? 'text-accent-600' : 'text-foreground-400 group-hover:text-foreground-700'}`}>
                      <i className={copied === ref.tag ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                      {copied === ref.tag ? 'Copié' : 'Copier'}
                    </span>
                  </button>
                  <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">{ref.label}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-link-m text-accent-600"></i>Lien direct de ce projet
            </h3>
            <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
              Adresse publique de la fiche — à partager ou à utiliser dans un bouton.
            </p>
            <div className="mt-3 flex items-center gap-2 bg-background-100 rounded-lg px-3 py-2">
              <span className="text-xs font-mono text-foreground-700 truncate flex-1">{publicPath}</span>
              <button
                type="button"
                onClick={() => copy(publicPath)}
                className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 transition-colors cursor-pointer flex-shrink-0"
                title="Copier le lien"
              >
                <i className={copied === publicPath ? 'ri-check-line text-accent-600' : 'ri-file-copy-line text-xs'}></i>
              </button>
            </div>
            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
            >
              <i className="ri-external-link-line"></i>
              Ouvrir la fiche
            </a>
          </div>
        </aside>
      </div>

      {fullscreen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85" onClick={() => setFullscreen(null)}>
          <button
            onClick={() => setFullscreen(null)}
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
          <img src={fullscreen} alt={item.titre} className="max-w-[92vw] max-h-[86vh] object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}