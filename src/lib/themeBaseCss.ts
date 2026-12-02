// ── CSS de base des thèmes Zifek ─────────────────────────────────────
// Chaque thème Zifek s'appuie sur un socle de classes sémantiques
// (.hero, .section, .container, .btn, .site-header, .site-footer…).
// Les thèmes « complets » redéfinissent ces classes dans leur propre
// feuille de style ; les thèmes minimaux les héritent d'ici.
//
// Ce CSS est injecté AVANT la feuille de style du thème, qui peut donc
// tout surcharger. Il consomme les variables de charte du marchand
// (--chart-*) générées depuis sa couleur principale.

export const THEME_SCOPE_CSS = `
  /* Typographie de base, limitée au contenu réellement issu du thème
     (.zifek-theme-scope). Ces règles restent hors couche CSS pour garder la
     priorité voulue à l'intérieur des gabarits du thème, sans jamais toucher
     aux pages de l'application (boutique, panier, compte…). */
  .zifek-theme-scope h1, .zifek-theme-scope h2, .zifek-theme-scope h3,
  .zifek-theme-scope h4, .zifek-theme-scope h5, .zifek-theme-scope h6 {
    font-family: 'Playfair Display', Georgia, serif;
    font-weight: 600;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--chart-fg, #1a1817);
  }
  .zifek-theme-scope h1 { font-size: clamp(2.2rem, 5vw, 3.6rem); }
  .zifek-theme-scope h2 { font-size: clamp(1.6rem, 3.5vw, 2.3rem); }
  .zifek-theme-scope h3 { font-size: clamp(1.15rem, 2vw, 1.45rem); }
  .zifek-theme-scope h4 { font-size: 1.08rem; }
  .zifek-theme-scope h5 { font-family: 'Inter', sans-serif; font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
  .zifek-theme-scope p { line-height: 1.7; }
  .zifek-theme-scope a { text-decoration: none; color: inherit; }
  .zifek-theme-scope ul { list-style: none; }
`;

export const THEME_BASE_CSS = `
/* Typographie et images : uniquement dans le contenu issu du thème.
   Ces règles ne doivent JAMAIS toucher les pages de l'application
   (fiches produit, listes, panier, tableau de bord), sinon les titres
   deviennent énormes et les images perdent leur cadrage. */
.zifek-theme-scope h1, .zifek-theme-scope h2, .zifek-theme-scope h3, .zifek-theme-scope h4, .zifek-theme-scope h5, .zifek-theme-scope h6 { font-family: 'Playfair Display', Georgia, serif; font-weight: 600; line-height: 1.15; letter-spacing: -0.02em; color: var(--chart-fg, #1a1817); }
.zifek-theme-scope h1 { font-size: clamp(2.2rem, 5vw, 3.6rem); }
.zifek-theme-scope h2 { font-size: clamp(1.6rem, 3.5vw, 2.3rem); }
.zifek-theme-scope h3 { font-size: clamp(1.15rem, 2vw, 1.45rem); }
.zifek-theme-scope h4 { font-size: 1.08rem; }
.zifek-theme-scope h5 { font-family: 'Inter', sans-serif; font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
.zifek-theme-scope p { line-height: 1.7; }
.zifek-theme-scope a { text-decoration: none; color: inherit; transition: color 200ms ease, opacity 200ms ease; }
.zifek-theme-scope ul { list-style: none; }

.zifek-theme-root { background: var(--chart-bg, #faf8f5); color: var(--chart-fg, #2d2a26); font-family: 'Inter', system-ui, -apple-system, sans-serif; font-size: 15px; line-height: 1.65; }
/* Les images du thème restent contenues ; celles de l'application gardent
   leur cadrage Tailwind (object-contain, hauteurs, ratios…). */
.zifek-theme-scope img { max-width: 100%; height: auto; }

.container { width: 100%; max-width: 1240px; margin: 0 auto; padding: 0 24px; }
.section { padding: 96px 0; }
.section-alt { background: var(--chart-bg-alt, #f5f1ec); }
.section-footer { text-align: center; margin-top: 48px; }
.section-tag, .page-tag, .hero-badge { display: inline-block; padding: 5px 14px; border-radius: 9999px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 16px; background: rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.1); color: var(--chart-primary, #c2654a); }
.section-header { text-align: center; margin-bottom: 56px; }
.section-header h2 { margin-bottom: 14px; }
.section-header p { font-size: 16px; color: var(--chart-fg-muted, #6b5e53); max-width: 560px; margin: 0 auto; line-height: 1.6; }

.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 30px; border-radius: 9999px; font-size: 14px; font-weight: 600; line-height: 1.2; cursor: pointer; transition: all 200ms ease-out; white-space: nowrap; border: none; text-decoration: none; }
.btn-primary { background: var(--chart-primary, #c2654a); color: var(--chart-primary-fg, #fff); }
.btn-primary:hover { background: var(--chart-primary-dark, #a8543b); transform: translateY(-1px); }
.btn-outline { background: transparent; color: var(--chart-primary, #c2654a); border: 1.5px solid var(--chart-primary, #c2654a); }
.btn-outline:hover { background: var(--chart-primary, #c2654a); color: var(--chart-primary-fg, #fff); }
.btn-sm { padding: 8px 18px; font-size: 13px; }
.btn-full { width: 100%; justify-content: center; }

.site-header { position: sticky; top: 0; z-index: 60; background: rgba(var(--chart-bg-r, 250), var(--chart-bg-g, 248), var(--chart-bg-b, 245), 0.92); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid rgba(0,0,0,0.06); }
.site-header .container { display: flex; align-items: center; justify-content: space-between; height: 64px; }
.logo { display: flex; align-items: center; gap: 8px; font-family: 'Playfair Display', Georgia, serif; font-size: 1.25rem; font-weight: 700; color: var(--chart-fg, #1a1817); flex-shrink: 0; }
.logo img { height: 36px; width: auto; border-radius: 6px; }
.main-nav { display: none; }
@media (min-width: 1024px) { .main-nav { display: flex; align-items: center; } }
.nav-list { display: flex; align-items: center; gap: 4px; }
.nav-link { display: block; padding: 8px 14px; border-radius: 8px; font-size: 14px; font-weight: 500; color: var(--chart-fg-muted, #5c534a); transition: all 200ms ease; }
.nav-link:hover { color: var(--chart-fg, #1a1817); background: rgba(0,0,0,0.04); }
.nav-link.active { color: var(--chart-primary, #c2654a); background: rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.08); font-weight: 600; }
.header-actions { display: flex; align-items: center; gap: 12px; }
.header-actions .social-icons { display: none; }
@media (min-width: 768px) { .header-actions .social-icons { display: flex; align-items: center; gap: 8px; } }
.social-link { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; color: var(--chart-fg-muted, #6b5e53); transition: all 200ms ease; font-size: 1rem; }
.social-link:hover { color: var(--chart-primary, #c2654a); background: rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.08); }

.hamburger { display: flex; flex-direction: column; gap: 5px; padding: 6px; background: none; border: none; cursor: pointer; z-index: 61; }
.hamburger-line { display: block; width: 22px; height: 2px; background: var(--chart-fg, #1a1817); border-radius: 2px; transition: all 250ms ease; }
@media (min-width: 1024px) { .hamburger { display: none; } }

.navmenu { position: fixed; top: 64px; left: 0; right: 0; bottom: 0; background: var(--chart-bg, #faf8f5); z-index: 59; overflow-y: auto; transform: translateX(-100%); transition: transform 300ms ease; display: flex; flex-direction: column; }
.navmenu.open { transform: translateX(0); }
@media (min-width: 1024px) { .navmenu { display: none; } }
.navmenu-list { padding: 20px 24px; display: flex; flex-direction: column; gap: 4px; }
.navmenu-link { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-radius: 12px; font-size: 15px; font-weight: 500; color: var(--chart-fg, #2d2a26); transition: background 150ms ease; }
.navmenu-link:hover { background: rgba(0,0,0,0.04); }
.has-dropdown { position: relative; }
.dropdown-menu { padding-left: 20px; margin-top: 4px; display: none; }
.has-dropdown.open .dropdown-menu { display: block; }
.dropdown-grid { display: grid; grid-template-columns: 1fr; gap: 16px; padding: 16px; background: rgba(0,0,0,0.02); border-radius: 12px; }
.dropdown-label { display: block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--chart-fg-subtle, #a09080); margin-bottom: 8px; }
.navmenu-social { padding: 24px; border-top: 1px solid rgba(0,0,0,0.06); }
.mobile-only { display: block; }
@media (min-width: 1024px) { .mobile-only { display: none; } }

.hero { padding: 120px 0 100px; text-align: center; background: linear-gradient(160deg, var(--chart-bg, #faf8f5) 0%, var(--chart-bg-alt, #f0ebe3) 40%, #e8dfd5 100%); position: relative; overflow: hidden; }
.hero-overlay { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 0%, rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.08), transparent 70%); }
.hero-content { max-width: 720px; margin: 0 auto; padding: 0 24px; position: relative; z-index: 2; }
.hero-title { margin-bottom: 20px; }
.hero-subtitle { font-size: 18px; line-height: 1.7; color: var(--chart-fg-muted, #6b5e53); max-width: 540px; margin: 0 auto 32px; }
.hero-actions { display: flex; align-items: center; justify-content: center; gap: 14px; flex-wrap: wrap; }

.page-header { padding: 80px 0 56px; text-align: center; background: linear-gradient(180deg, var(--chart-bg-alt, #f5f1ec), var(--chart-bg, #faf8f5)); }
.page-header h1 { margin-bottom: 12px; }
.page-header p { font-size: 16px; color: var(--chart-fg-muted, #6b5e53); max-width: 520px; margin: 0 auto; }

.about-preview { display: grid; grid-template-columns: 1fr; gap: 40px; align-items: center; }
@media (min-width: 768px) { .about-preview { grid-template-columns: 1.2fr 0.8fr; } }
.about-preview-content h2 { margin-bottom: 16px; }
.about-layout { display: grid; grid-template-columns: 1fr; gap: 40px; align-items: start; }
@media (min-width: 768px) { .about-layout { grid-template-columns: 1.2fr 0.8fr; } }
.about-content { font-size: 15px; color: var(--chart-fg-muted, #6b5e53); line-height: 1.7; }
.about-image { display: flex; align-items: center; justify-content: center; }

.cta-block { text-align: center; padding: 64px 32px; background: linear-gradient(135deg, var(--chart-bg-alt, #f5f1ec), #efe7dd); border-radius: 20px; }
.cta-block h2 { margin-bottom: 12px; }
.cta-block p { font-size: 16px; color: var(--chart-fg-muted, #6b5e53); margin-bottom: 24px; max-width: 480px; margin-left: auto; margin-right: auto; }
.cta-actions { display: flex; align-items: center; justify-content: center; gap: 16px; flex-wrap: wrap; }
.cta-phone { font-size: 14px; color: var(--chart-fg-muted, #6b5e53); }
.cta-phone a { color: var(--chart-primary, #c2654a); font-weight: 600; }

.newsletter-block { display: flex; flex-direction: column; gap: 24px; align-items: center; text-align: center; padding: 48px 32px; background: linear-gradient(135deg, var(--chart-bg-alt, #f5f1ec), #efe7dd); border-radius: 20px; }
@media (min-width: 768px) { .newsletter-block { flex-direction: row; text-align: left; justify-content: space-between; } }
.newsletter-icon { font-size: 2rem; color: var(--chart-primary, #c2654a); opacity: 0.5; }

.contact-layout { display: grid; grid-template-columns: 1fr; gap: 32px; }
@media (min-width: 768px) { .contact-layout { grid-template-columns: 1.2fr 0.8fr; } }
.contact-form-wrapper { background: #fff; border-radius: 16px; padding: 32px; border: 1px solid rgba(0,0,0,0.06); }
.contact-info-card { background: var(--chart-bg-alt, #f5f1ec); border-radius: 16px; padding: 32px; display: flex; flex-direction: column; gap: 24px; }
.contact-info-item { display: flex; align-items: flex-start; gap: 12px; }
.contact-info-item i { width: 36px; height: 36px; border-radius: 10px; background: rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.1); color: var(--chart-primary, #c2654a); display: flex; align-items: center; justify-content: center; font-size: 1rem; flex-shrink: 0; }
.contact-info-label { display: block; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--chart-fg-subtle, #a09080); margin-bottom: 2px; }
.contact-info-item span, .contact-info-item a { font-size: 14px; color: var(--chart-fg, #2d2a26); }
.contact-social-icons { display: flex; gap: 8px; margin-top: 8px; }

.booking-layout { display: grid; grid-template-columns: 1fr; gap: 32px; }
@media (min-width: 768px) { .booking-layout { grid-template-columns: 1.2fr 0.8fr; } }
.booking-form-wrapper { background: #fff; border-radius: 16px; padding: 32px; border: 1px solid rgba(0,0,0,0.06); }
.booking-info { background: var(--chart-bg-alt, #f5f1ec); border-radius: 16px; padding: 32px; }
.booking-info-list { display: flex; flex-direction: column; gap: 20px; }

.success-block { text-align: center; padding: 64px 24px; max-width: 480px; margin: 0 auto; }
.success-icon { width: 72px; height: 72px; border-radius: 50%; background: var(--chart-accent-light, #e8f0e3); color: var(--chart-accent-dark, #5a8a4a); display: flex; align-items: center; justify-content: center; margin: 0 auto 24px; font-size: 2rem; }
.success-block p { font-size: 15px; color: var(--chart-fg-muted, #6b5e53); margin-bottom: 32px; }
.success-actions { display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; }

.blog-layout { display: grid; grid-template-columns: 1fr; gap: 32px; }
.blog-article { max-width: 720px; margin: 0 auto; }

.auth-wrapper { display: flex; align-items: center; justify-content: center; min-height: 50vh; }
.auth-card { width: 100%; max-width: 420px; background: #fff; border-radius: 16px; padding: 40px 32px; border: 1px solid rgba(0,0,0,0.06); }
.auth-header { text-align: center; margin-bottom: 32px; }
.auth-form { display: flex; flex-direction: column; gap: 20px; }
.auth-alt { text-align: center; font-size: 14px; color: var(--chart-fg-muted, #6b5e53); }
.auth-link { color: var(--chart-primary, #c2654a); font-weight: 600; }

.form-group { display: flex; flex-direction: column; gap: 6px; }
.form-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--chart-fg-muted, #5c534a); }
.form-input { width: 100%; padding: 12px 16px; border: 1.5px solid #e0d8cf; border-radius: 10px; font-size: 14px; font-family: 'Inter', sans-serif; color: var(--chart-fg, #1a1817); background: #fefdfb; transition: border-color 200ms ease, box-shadow 200ms ease; outline: none; }
.form-input:focus { border-color: var(--chart-primary, #c2654a); box-shadow: 0 0 0 3px rgba(var(--chart-primary-r, 194), var(--chart-primary-g, 101), var(--chart-primary-b, 74), 0.1); }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.form-hint { font-size: 11px; color: var(--chart-fg-subtle, #a09080); margin-top: 2px; }

.card { background: #fff; border-radius: 14px; padding: 32px; border: 1px solid rgba(0,0,0,0.06); transition: all 250ms ease-out; }
.card:hover { transform: translateY(-3px); border-color: rgba(0,0,0,0.12); }
.card h3 { font-size: 18px; margin-bottom: 10px; font-family: 'Inter', sans-serif; font-weight: 600; letter-spacing: -0.01em; }
.card p { font-size: 14px; color: var(--chart-fg-muted, #6b5e53); line-height: 1.6; }
.grid-2, .grid-3, .grid-4 { display: grid; grid-template-columns: 1fr; gap: 24px; }
@media (min-width: 640px) { .grid-2, .grid-3, .grid-4 { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 1024px) { .grid-3 { grid-template-columns: repeat(3, 1fr); } .grid-4 { grid-template-columns: repeat(4, 1fr); } }
.product-grid, .service-card { display: grid; grid-template-columns: 1fr; gap: 24px; }
@media (min-width: 640px) { .product-grid, .service-card { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 1024px) { .product-grid { grid-template-columns: repeat(4, 1fr); } .service-card { grid-template-columns: repeat(3, 1fr); } }

.product-detail, .service-detail { max-width: 900px; margin: 0 auto; }
.back-link { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; color: var(--chart-fg-muted, #6b5e53); font-weight: 500; margin-bottom: 24px; transition: color 150ms ease; }
.back-link:hover { color: var(--chart-primary, #c2654a); }

.legal-content { max-width: 720px; margin: 0 auto; font-size: 15px; line-height: 1.75; color: var(--chart-fg, #2d2a26); }
.legal-content h2 { font-family: 'Inter', sans-serif; font-size: 1.1rem; margin-top: 40px; margin-bottom: 12px; }
.legal-content ul { padding-left: 20px; margin: 12px 0; }
.legal-content ul li { list-style: disc; margin-bottom: 6px; color: var(--chart-fg-muted, #6b5e53); }
.legal-content a { color: var(--chart-primary, #c2654a); font-weight: 500; }

.cart-container { max-width: 800px; margin: 0 auto; }
.cart-empty { text-align: center; padding: 64px 24px; }
.cart-empty-icon { font-size: 3rem; color: #d0c8bc; margin-bottom: 20px; display: block; }

.faq-wrapper { max-width: 720px; margin: 0 auto; }
.faq-item-trigger { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 20px 8px; background: none; border: none; cursor: pointer; text-align: left; font-family: 'Inter', sans-serif; }
.faq-item-question { font-size: 15px; font-weight: 600; color: var(--chart-fg, #2d2a26); flex: 1; }

.gallery-filters { display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 40px; flex-wrap: wrap; }
.gallery-filter { padding: 8px 20px; border-radius: 9999px; font-size: 13px; font-weight: 500; border: 1.5px solid #e0d8cf; background: transparent; color: var(--chart-fg-muted, #6b5e53); cursor: pointer; transition: all 200ms ease; font-family: 'Inter', sans-serif; }
.gallery-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
@media (min-width: 640px) { .gallery-grid { grid-template-columns: repeat(3, 1fr); } }
@media (min-width: 1024px) { .gallery-grid { grid-template-columns: repeat(4, 1fr); gap: 20px; } }
.gallery-item { position: relative; border-radius: 14px; overflow: hidden; cursor: pointer; aspect-ratio: 1; background: var(--chart-bg-alt, #f0ebe3); }

.site-footer { background: var(--chart-fg, #1a1817); color: #b8a99a; padding: 0; margin-top: auto; }
.site-footer .container { padding-top: 56px; }
.site-footer a { color: inherit; }
.footer-newsletter { display: flex; flex-direction: column; gap: 20px; padding: 32px; background: rgba(255,255,255,0.04); border-radius: 16px; margin-bottom: 48px; }
@media (min-width: 768px) { .footer-newsletter { flex-direction: row; align-items: center; justify-content: space-between; } }
.footer-grid { display: grid; grid-template-columns: 1fr; gap: 32px; }
@media (min-width: 480px) { .footer-grid { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 1024px) { .footer-grid { grid-template-columns: 2fr 1fr 1fr 1fr; } }
.footer-brand { display: flex; align-items: center; gap: 10px; }
.footer-brand-name { font-family: 'Playfair Display', Georgia, serif; font-size: 1.1rem; font-weight: 700; color: #fff; }
.footer-description { font-size: 13px; color: var(--chart-fg-subtle, #8a8078); line-height: 1.6; max-width: 280px; }
.footer-col-title { color: #fff; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 16px; font-family: 'Inter', sans-serif; }
.footer-links { display: flex; flex-direction: column; gap: 10px; }
.footer-links a { font-size: 13px; color: var(--chart-fg-subtle, #8a8078); }
.footer-links a:hover { color: #fff; }
.footer-contact { display: flex; flex-direction: column; gap: 10px; }
.footer-contact li { display: flex; align-items: flex-start; gap: 10px; font-size: 13px; color: var(--chart-fg-subtle, #8a8078); }
.footer-bottom { display: flex; flex-direction: column; gap: 16px; align-items: center; padding: 24px 0; margin-top: 48px; border-top: 1px solid rgba(255,255,255,0.08); text-align: center; }
@media (min-width: 640px) { .footer-bottom { flex-direction: row; justify-content: space-between; } }
.footer-bottom-left p { font-size: 13px; color: #6b5e53; }

.animate-fade-in { animation: zfFadeInUp 600ms ease-out forwards; }
@keyframes zfFadeInUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }

@media (max-width: 767px) {
  .section { padding: 64px 0; }
  .page-header { padding: 56px 0 40px; }
  .hero { padding: 80px 0 64px; }
  .cta-block { padding: 40px 20px; }
  .site-header .container { height: 56px; }
}
`;