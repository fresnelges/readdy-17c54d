import { useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { isAssociationAccount } from '@/lib/accountType';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Vocabulaire « Client » / « Membre »
// Dans une association (typecompte 80), on ne parle jamais de « client » :
// on parle de « membre ». Ce hook centralise le libellé pour que tous les
// écrans (menu, listes, titres, messages vides) restent cohérents.
// ─────────────────────────────────────────────────────────────

export interface MemberWording {
  /** « Membre » ou « Client » */
  singular: string;
  /** « Membres » ou « Clients » */
  plural: string;
  /** « membre » ou « client » (minuscule, pour les phrases) */
  lowerSingular: string;
  /** « membres » ou « clients » */
  lowerPlural: string;
  /** Vrai quand le compte est une association. */
  isAssociation: boolean;
}

export function useMemberWording(): MemberWording {
  const { user } = useAuth();
  const isAssociation = isAssociationAccount(user?.typecompte);

  return useMemo(() => {
    if (isAssociation) {
      return {
        singular: 'Membre',
        plural: 'Membres',
        lowerSingular: 'membre',
        lowerPlural: 'membres',
        isAssociation: true,
      };
    }
    return {
      singular: 'Client',
      plural: 'Clients',
      lowerSingular: 'client',
      lowerPlural: 'clients',
      isAssociation: false,
    };
  }, [isAssociation]);
}

export default useMemberWording;