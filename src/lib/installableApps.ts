// ─────────────────────────────────────────────────────────────
// Applications Zifek installables depuis l'AppStore.
// Cette liste est partagée par le dashboard commerçant ET par l'espace
// association pour que le menu latéral affiche exactement les mêmes apps,
// au même endroit, avec la même icône.
// ─────────────────────────────────────────────────────────────

export interface InstallableApp {
  nompage: string;
  label: string;
  icon: string;
}

export const INSTALLABLE_APPS: InstallableApp[] = [
  { nompage: 'analytics-advanced', label: 'Analytics Avancés', icon: 'ri-line-chart-line' },
  { nompage: 'customers-manager', label: 'Gestion Clients', icon: 'ri-user-settings-line' },
  { nompage: 'whatsapp-button', label: 'Bouton WhatsApp', icon: 'ri-whatsapp-line' },
  { nompage: 'ai-shopper', label: 'AI Shopper', icon: 'ri-robot-2-line' },
  { nompage: 'customer-support', label: 'Service Client', icon: 'ri-customer-service-2-line' },
  { nompage: 'facebook-pixel', label: 'Facebook Pixel', icon: 'ri-facebook-circle-line' },
  { nompage: 'ia-reporting', label: 'Analyse & Reporting IA', icon: 'ri-brain-line' },
  { nompage: 'ma-fidelite', label: 'Ma Fidélité', icon: 'ri-heart-line' },
  { nompage: 'fidelite-recompenses', label: 'Fidélité & Récompenses', icon: 'ri-vip-crown-line' },
  { nompage: 'mon-assistant', label: 'Mon Assistant', icon: 'ri-robot-2-line' },
  { nompage: 'paypal', label: 'PayPal', icon: 'ri-paypal-line' },
  { nompage: 'file-manager', label: 'File Manager', icon: 'ri-folder-line' },
  { nompage: 'forms', label: 'Forms', icon: 'ri-survey-line' },
  { nompage: 'zcalendar', label: 'ZCalendar', icon: 'ri-calendar-line' },
  { nompage: 'zifekbi', label: 'ZifekBI', icon: 'ri-bar-chart-box-line' },
  { nompage: 'gestionpro', label: 'GESTIONPRO', icon: 'ri-projector-line' },
  { nompage: 'zcall', label: 'ZCall', icon: 'ri-vidicon-line' },
  { nompage: 'community', label: 'Communauté', icon: 'ri-discuss-line' },
  { nompage: 'formation', label: 'Formation', icon: 'ri-graduation-cap-line' },
  { nompage: 'hebergement', label: 'Hébergement', icon: 'ri-hotel-line' },
  { nompage: 'finance', label: 'Zifek Finance', icon: 'ri-funds-line' },
  { nompage: 'sportteam', label: 'SPORT TEAM', icon: 'ri-basketball-line' },
  { nompage: 'gksimulator', label: 'GK Simulator', icon: 'ri-line-chart-line' },
  { nompage: 'content-studio', label: 'Content Studio', icon: 'ri-quill-pen-ai-line' },
  { nompage: 'zstudio', label: 'ZStudio', icon: 'ri-magic-line' },
  { nompage: 'notion', label: 'API Notion', icon: 'ri-sticky-note-2-line' },
];

/** Icône et libellé d'une application à partir de son identifiant de page. */
export function appMeta(nompage: string): InstallableApp {
  return (
    INSTALLABLE_APPS.find((app) => app.nompage === nompage) || {
      nompage,
      label: nompage,
      icon: 'ri-apps-2-line',
    }
  );
}

/** Lien vers la page d'une application installée. */
export function appPath(nompage: string): string {
  return `/dashboard/${nompage}`;
}