import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import { listPublicDirectory, type CommunityDirectoryItem } from '@/lib/community';

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Warm%20abstract%20gathering%20of%20people%20around%20a%20table%20in%20soft%20beige%20earth%20tones%2C%20minimal%20editorial%20photography%20with%20gentle%20shadows&width=800&height=500&seq=community-directory-cover-2026&orientation=landscape';

export default function CommunityDirectoryPage() {
  const [items, setItems] = useState<CommunityDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const rows = await listPublicDirectory(60);
        if (alive) setItems(rows);
      } catch {
        if (alive) setError('Impossible de charger les communautés pour le moment.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(({ community }) =>
      `${community.name} ${community.description || ''}`.toLowerCase().includes(q),
    );
  }, [items, query]);

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />

      <header className="pt-24 md:pt-32 pb-8 px-4 md:px-6 lg:px-10 bg-background-100">
        <div className="max-w-6xl mx-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-100 text-accent-900 text-xs font-semibold">
            <i className="ri-compass-3-line"></i>Découverte
          </span>
          <h1 className="mt-4 text-2xl md:text-4xl font-bold font-heading text-foreground-950 leading-tight max-w-3xl">
            Toutes les communautés publiques
          </h1>
          <p className="mt-2 text-sm md:text-base text-foreground-600 max-w-2xl">
            Rejoignez un espace d’échange autour d’un centre d’intérêt : texte, salons vocaux et visio.
          </p>

          <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative w-full sm:max-w-sm">
              <i className="ri-search-line absolute left-3.5 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher une communauté…"
                className="w-full h-11 pl-10 pr-3 box-border rounded-full border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <Link
              to="/communaute"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full bg-foreground-950 text-background-50 text-sm font-semibold hover:bg-foreground-800 transition-colors no-underline whitespace-nowrap"
            >
              <i className="ri-team-line"></i>
              L’espace communauté Zifek
            </Link>
          </div>
        </div>
      </header>

      <main className="px-4 md:px-6 lg:px-10 py-10 md:py-14">
        <div className="max-w-6xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : error ? (
            <div className="text-center py-16">
              <i className="ri-error-warning-line text-2xl text-foreground-300"></i>
              <p className="mt-3 text-sm text-foreground-500">{error}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 border border-background-200/70 rounded-xl bg-background-50">
              <div className="w-14 h-14 mx-auto rounded-full bg-background-100 flex items-center justify-center">
                <i className="ri-discuss-line text-xl text-foreground-400"></i>
              </div>
              <h2 className="mt-4 text-base font-bold font-heading text-foreground-950">Aucune communauté publique</h2>
              <p className="mt-1 text-sm text-foreground-500 max-w-md mx-auto">
                {query
                  ? 'Aucune communauté ne correspond à votre recherche.'
                  : 'Soyez le premier à ouvrir une communauté publique depuis votre espace marchand.'}
              </p>
              <Link
                to="/dashboard/appstore"
                className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 whitespace-nowrap"
              >
                <i className="ri-add-line"></i>Installer l’application Communauté
              </Link>
            </div>
          ) : (
            <>
              <p className="text-xs text-foreground-400 mb-4">
                {filtered.length} communauté{filtered.length > 1 ? 's' : ''} publique{filtered.length > 1 ? 's' : ''}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5 auto-rows-fr">
                {filtered.map(({ community, memberCount, channelCount }) => {
                  const paid = community.access_type === 'paid';
                  return (
                    <article
                      key={community.id}
                      className="h-full flex flex-col bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-primary-200 transition-colors"
                    >
                      <div className="relative w-full h-28 bg-background-100 overflow-hidden">
                        <img
                          src={community.cover || FALLBACK_COVER}
                          alt={community.name}
                          title={`${community.name} — communauté Zifek`}
                          className="w-full h-full object-cover object-top"
                        />
                        <span
                          className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            paid ? 'bg-accent-500 text-background-50' : 'bg-background-50/95 text-foreground-700'
                          }`}
                        >
                          <i className={paid ? 'ri-coin-line' : 'ri-check-line'}></i>
                          {paid
                            ? `${Number(community.price || 0).toLocaleString('fr-FR')} ${community.currency || ''}`
                            : 'Gratuit'}
                        </span>
                      </div>

                      <div className="p-4 flex flex-col flex-1">
                        <Link
                          to={`/communautes/${community.slug || community.id}`}
                          className="text-sm font-bold font-heading text-foreground-950 line-clamp-1 no-underline hover:text-primary-700 transition-colors"
                        >
                          {community.name}
                        </Link>
                        <p className="mt-1 text-xs text-foreground-500 leading-relaxed line-clamp-2 flex-1">
                          {community.description || 'Un espace d’échange autour d’un centre d’intérêt commun.'}
                        </p>

                        <div className="mt-3 flex items-center gap-3 text-[11px] text-foreground-400">
                          <span className="flex items-center gap-1">
                            <i className="ri-group-line"></i>
                            {memberCount} membre{memberCount > 1 ? 's' : ''}
                          </span>
                          <span className="flex items-center gap-1">
                            <i className="ri-hashtag"></i>
                            {channelCount} salon{channelCount > 1 ? 's' : ''}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <Link
                            to={`/communautes/${community.slug || community.id}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold no-underline hover:bg-background-200/70 transition-colors whitespace-nowrap"
                          >
                            <i className="ri-eye-line"></i>
                            Voir
                          </Link>
                          <Link
                            to={`/community/${community.slug || community.id}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
                          >
                            <i className="ri-login-circle-line"></i>
                            Rejoindre
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}