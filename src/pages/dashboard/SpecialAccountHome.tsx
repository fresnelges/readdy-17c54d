import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TYPE_COMPTE_DEVELOPPEUR, TYPE_COMPTE_REVENDEUR } from '@/lib/accountType';

/**
 * Tableau de bord d'accueil des types de compte sans boutique marchande
 * (revendeur et développeur). Il remplace les indicateurs de vente par des
 * raccourcis réellement utiles à ces profils.
 */

interface Tile {
  to: string;
  label: string;
  hint: string;
  icon: string;
  tone: string;
}

const REVENDEUR_TILES: Tile[] = [
  { to: '/dashboard/products', label: 'Mon catalogue', hint: 'Produits à revendre et marges', icon: 'ri-shopping-bag-3-line', tone: 'bg-primary-100 text-primary-700' },
  { to: '/dashboard/orders', label: 'Commandes', hint: 'Suivre et livrer les ventes', icon: 'ri-shopping-cart-2-line', tone: 'bg-accent-100 text-accent-700' },
  { to: '/dashboard/customers', label: 'Mes clients', hint: 'Fichier client et historique', icon: 'ri-user-heart-line', tone: 'bg-secondary-100 text-secondary-800' },
  { to: '/dashboard/wallet', label: 'Portefeuille', hint: 'Gains, retraits et soldes', icon: 'ri-wallet-3-line', tone: 'bg-background-200/70 text-foreground-700' },
  { to: '/dashboard/mylinks-stats', label: 'Mes liens', hint: 'Trafic et clics de vos liens', icon: 'ri-link-m', tone: 'bg-primary-50 text-primary-700' },
  { to: '/dashboard/store', label: 'Ma vitrine', hint: 'Nom, logo et présentation', icon: 'ri-store-2-line', tone: 'bg-accent-50 text-accent-700' },
];

const DEV_TILES: Tile[] = [
  { to: '/developpeur', label: 'Espace développeur', hint: 'Thèmes, gabarits et aperçus', icon: 'ri-code-s-slash-line', tone: 'bg-primary-100 text-primary-700' },
  { to: '/dashboard/themestore', label: 'Bibliothèque de thèmes', hint: 'Installer ou changer de design', icon: 'ri-palette-line', tone: 'bg-accent-100 text-accent-700' },
  { to: '/api', label: 'API & documentation', hint: 'Points d’entrée et clés', icon: 'ri-braces-line', tone: 'bg-secondary-100 text-secondary-800' },
  { to: '/dashboard/settings?tab=integrations', label: 'Paramètres & intégrations', hint: 'Compte, paiements et connexions', icon: 'ri-settings-5-line', tone: 'bg-background-200/70 text-foreground-700' },
  { to: '/dashboard/media', label: 'Médias', hint: 'Images et fichiers du projet', icon: 'ri-image-2-line', tone: 'bg-primary-50 text-primary-700' },
  { to: '/dashboard/documents', label: 'Documents', hint: 'Word, Excel et présentations', icon: 'ri-file-text-line', tone: 'bg-accent-50 text-accent-700' },
];

export default function SpecialAccountHome() {
  const { user } = useAuth();
  const isDev = Number(user?.typecompte) === TYPE_COMPTE_DEVELOPPEUR;
  const tiles = isDev ? DEV_TILES : REVENDEUR_TILES;

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-background-100/70 border border-background-200/70 p-5 md:p-7">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-50 text-[11px] font-semibold text-foreground-600 border border-background-200/70">
          <i className={isDev ? 'ri-code-s-slash-line' : 'ri-store-2-line'}></i>
          {isDev ? 'Compte développeur' : 'Compte revendeur'}
        </span>
        <h1 className="mt-3 text-xl md:text-2xl font-bold font-heading text-foreground-950">
          Bonjour {user?.name || ''} 👋
        </h1>
        <p className="mt-1.5 text-sm text-foreground-600 max-w-2xl leading-relaxed">
          {isDev
            ? 'Retrouvez ici vos outils de conception : thèmes, API, modules du socle et bibliothèque de médias.'
            : 'Votre activité de revente en un coup d’œil : catalogue, commandes, clients et gains.'}
        </p>
      </section>

      <section>
        <h2 className="text-sm font-bold font-heading text-foreground-950 mb-3">Accès rapides</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tiles.map((tile) => (
            <Link
              key={tile.to}
              to={tile.to}
              className="group bg-background-50 border border-background-200/70 rounded-lg p-4 hover:border-primary-300/70 transition-colors cursor-pointer flex items-start gap-3"
            >
              <span className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${tile.tone}`}>
                <i className={tile.icon}></i>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-foreground-900">{tile.label}</span>
                <span className="block text-xs text-foreground-500 mt-0.5 leading-relaxed">{tile.hint}</span>
              </span>
              <i className="ri-arrow-right-s-line text-foreground-300 ml-auto flex-shrink-0 group-hover:text-primary-600 transition-colors"></i>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-background-200/70 bg-background-50 p-4">
        <p className="text-xs text-foreground-600 leading-relaxed flex items-start gap-2">
          <i className="ri-information-line text-primary-600 mt-0.5"></i>
          <span>
            Votre type de compte ne dispose pas d’indicateurs de vente : les pages ci-dessus vous donnent
            uniquement les outils adaptés à votre activité.
          </span>
        </p>
      </section>
    </div>
  );
}