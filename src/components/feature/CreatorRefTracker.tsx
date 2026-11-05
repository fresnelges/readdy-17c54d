import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { captureCreatorRef, trackCreatorRefClick } from '@/lib/creatorRef';

/**
 * Suivi des liens créateurs sur TOUTES les pages publiques.
 *
 * Le composant lit le paramètre `?ref=CODE`, le mémorise pour la visite puis
 * enregistre un clic réel (une seule fois par session). Il ne rend rien.
 */
export default function CreatorRefTracker() {
  const location = useLocation();

  useEffect(() => {
    const code = captureCreatorRef();
    if (!code) return;
    void trackCreatorRefClick(code, location.pathname);
  }, [location.pathname, location.search]);

  return null;
}