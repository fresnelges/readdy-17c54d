import { useAuth } from '@/hooks/useAuth';
import { normalizeCurrency } from '@/lib/currency';

/**
 * useMerchantCurrency — LA devise unique du marchand.
 *
 * Le marchand choisit sa devise UNE SEULE FOIS dans
 * Paramètres → Profil → Préférences. Tout le reste s'aligne dessus :
 * le dashboard, toutes les applications installées et la boutique publique.
 *
 * Ne jamais réintroduire de sélecteur de devise ailleurs : on consomme ce hook.
 */
export function useMerchantCurrency(): string {
  const { user } = useAuth();
  return normalizeCurrency(user?.monaie || 'MAD');
}

export default useMerchantCurrency;