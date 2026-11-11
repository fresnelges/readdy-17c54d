import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { getMainSiteUrl } from '@/lib/domain';
import { resolveMediaUrl } from '@/lib/mediaUrl';

/**
 * Balise `{{account_button}}` — bouton compte NATIF de la barre de navigation.
 *
 * Comportement (identique à la navbar intégrée) :
 *  • session ouverte → avatar + NOM D'UTILISATEUR, clic vers l'espace compte ;
 *  • aucune session  → bouton « Connexion » vers la page de connexion client.
 *
 * Elle remplace les boutons « Se connecter » codés en dur dans le HTML du
 * thème, qui restaient visibles même une fois l'utilisateur connecté.
 */
export function AccountButtonTag() {
  const { user } = useAuth();
  const mainSite = getMainSiteUrl();

  if (!user) {
    return (
      <Link
        to="/login-client"
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-accent-500 text-background-50 hover:bg-accent-600 text-sm font-medium no-underline whitespace-nowrap transition-colors"
      >
        <i className="ri-user-line text-sm"></i>
        <span>Connexion</span>
      </Link>
    );
  }

  const displayName = user.nomcommerce || user.name || user.user_name || 'Mon compte';
  const avatar = resolveMediaUrl(user.image || '');

  return (
    <Link
      to={`${mainSite}/mon-compte`}
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-accent-100/70 text-accent-700 hover:bg-accent-200/70 text-sm font-medium no-underline whitespace-nowrap transition-colors"
      title={`Espace de ${displayName}`}
    >
      <span className="w-6 h-6 rounded-full bg-accent-300 flex items-center justify-center overflow-hidden flex-shrink-0">
        {avatar ? (
          <img src={avatar} alt={displayName} className="w-full h-full object-cover" />
        ) : (
          <i className="ri-user-line text-[12px] text-accent-700"></i>
        )}
      </span>
      <span className="max-w-[140px] truncate">{displayName}</span>
      <i className="ri-arrow-right-s-line text-xs opacity-70"></i>
    </Link>
  );
}

/** Balise `{{cart_button}}` — bouton panier natif avec compteur d'articles. */
export function CartButtonTag() {
  const { count } = useCart();
  return (
    <Link
      to="/cart"
      className="relative inline-flex items-center justify-center w-9 h-9 rounded-full text-foreground-600 hover:text-foreground-900 hover:bg-background-100 no-underline transition-colors"
      aria-label="Panier"
    >
      <i className="ri-shopping-cart-line text-lg"></i>
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary-500 text-background-50 text-[10px] font-bold flex items-center justify-center">
          {count}
        </span>
      )}
    </Link>
  );
}

export default AccountButtonTag;