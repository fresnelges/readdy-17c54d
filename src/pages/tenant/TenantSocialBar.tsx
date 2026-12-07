import { useTenant } from '@/hooks/useTenant';

// ─────────────────────────────────────────────────────────────
// Barre « Suivez-nous » du site public.
// Affichée quand le thème actif fournit son propre pied de page (auquel cas
// TenantFooter n'est pas rendu). Les liens proviennent des paramètres du
// commerce (Tableau de bord → Paramètres → Réseaux sociaux).
// ─────────────────────────────────────────────────────────────

export default function TenantSocialBar() {
  const { tenant } = useTenant();
  if (!tenant) return null;

  const socialLinks = [
    { key: 'facebook', icon: 'ri-facebook-circle-line', url: tenant.lienfacebook, label: 'Facebook' },
    { key: 'instagram', icon: 'ri-instagram-line', url: tenant.lieninstagram, label: 'Instagram' },
    { key: 'tiktok', icon: 'ri-tiktok-line', url: tenant.lientiktok, label: 'TikTok' },
    { key: 'twitter', icon: 'ri-twitter-x-line', url: tenant.lientwitter, label: 'X' },
    { key: 'linkedin', icon: 'ri-linkedin-box-line', url: tenant.lienlinkedin, label: 'LinkedIn' },
    { key: 'youtube', icon: 'ri-youtube-line', url: tenant.lienyoutube, label: 'YouTube' },
  ].filter((s) => /^https?:\/\//i.test((s.url || '').trim()));

  if (socialLinks.length === 0) return null;

  return (
    <div className="w-full border-t border-background-200/70 bg-background-100">
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-400 flex items-center gap-1.5">
          <i className="ri-links-line"></i>
          Suivez-nous
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {socialLinks.map((s) => (
            <a
              key={s.key}
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              title={s.label}
              aria-label={s.label}
              className="w-9 h-9 flex items-center justify-center rounded-full bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-primary-100 hover:text-primary-600 transition-colors no-underline"
            >
              <i className={s.icon}></i>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}