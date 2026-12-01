import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  TYPE_COMPTE_CLIENT,
  isAssociationAccount,
  isCreatorAccount,
  isSpecialAccount,
} from '@/lib/accountType';
import DashboardPage from '@/pages/dashboard/page';
import SpecialAccountHome from '@/pages/dashboard/SpecialAccountHome';

/**
 * Porte d'entrée de /dashboard : chaque type de compte (reconnu par son ID,
 * jamais par son libellé) est envoyé vers son espace dédié.
 */
export default function DashboardHome() {
  const { user } = useAuth();

  // Un compte utilisateur normal n'a pas de tableau de bord marchand :
  // on l'envoie directement dans son espace personnel.
  if (user && Number(user.typecompte) === TYPE_COMPTE_CLIENT) {
    return <Navigate to="/mon-compte" replace />;
  }
  if (user && isCreatorAccount(user.typecompte)) {
    return <Navigate to="/createur" replace />;
  }
  if (user && isAssociationAccount(user.typecompte)) {
    return <Navigate to="/association" replace />;
  }
  // Revendeur / développeur : accueil dédié, sans indicateurs de vente.
  if (user && isSpecialAccount(user.typecompte)) {
    return <SpecialAccountHome />;
  }
  return <DashboardPage />;
}