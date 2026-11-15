/** Chemin de base de l'application SPORT TEAM selon l'espace courant. */
export function sportBasePath(pathname: string): string {
  return pathname.startsWith('/association') ? '/association/sportteam' : '/dashboard/sportteam';
}