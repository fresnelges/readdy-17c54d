import { Link } from 'react-router-dom';
import { DEFAULT_COMMISSION_PERCENT, PARTNERSHIP_MODES, VERIFICATION_STEPS } from '@/lib/referencement';
import ReferencementFaq from '@/pages/referencement/presentation/components/ReferencementFaq';

const READS = ['Titre', 'Description', 'Prix', 'Stock', 'Photos', 'Ville et pays', 'Créneaux', 'Lien de la fiche'];
const SENDS = ['Nouvelle commande', 'Changement de statut', 'Nouvelle réservation', 'Visite venue du chat', 'Clic sur une fiche', 'Mot-clé recherché'];

const STEPS = [
  {
    icon: 'ri-file-add-line',
    title: '1 · Vous créez votre compte',
    text: 'Nom du site, adresse internet, type d’activité et une adresse e-mail de contact sur votre domaine.',
    tone: 'bg-primary-100 text-primary-700',
  },
  {
    icon: 'ri-plug-line',
    title: '2 · Vous branchez votre catalogue',
    text: 'Une adresse sur votre site expose vos fiches : produits, services, réservations, créneaux et photos.',
    tone: 'bg-accent-100 text-accent-700',
  },
  {
    icon: 'ri-shield-check-line',
    title: '3 · Vous faites vérifier le site',
    text: 'Un code envoyé à l’adresse de votre domaine, puis un contrôle manuel de l’équipe Zifek.',
    tone: 'bg-secondary-100 text-secondary-700',
  },
  {
    icon: 'ri-line-chart-line',
    title: '4 · Vous suivez les résultats',
    text: 'Affichages, clics, mots-clés utilisés, commandes reçues et commissions : tout est visible dans votre espace.',
    tone: 'bg-primary-100 text-primary-700',
  },
];

const PROFILES = [
  { icon: 'ri-store-2-line', label: 'Boutique en ligne', text: 'Produits, variantes, stocks et promotions.' },
  { icon: 'ri-tools-line', label: 'Prestataire de services', text: 'Prestations avec durées et créneaux.' },
  { icon: 'ri-hotel-line', label: 'Hébergement', text: 'Logements, disponibilités et réservations.' },
  { icon: 'ri-restaurant-2-line', label: 'Restaurant', text: 'Menu, plats du jour et commandes.' },
];

export default function ReferencementPresentationPage() {
  return (
    <div className="min-h-screen bg-background-50">
      {/* ── En-tête public ── */}
      <header className="sticky top-0 z-40 bg-background-50/95 backdrop-blur-md border-b border-background-200/70">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-foreground-950 flex items-center justify-center flex-shrink-0">
              <i className="ri-store-2-line text-background-50 text-base"></i>
            </span>
            <span className="font-heading font-bold tracking-tight text-foreground-950">ZIFEK</span>
            <span className="hidden sm:inline-flex ml-1 px-2 py-0.5 rounded-full bg-background-100 text-[10px] font-semibold text-foreground-600 whitespace-nowrap">
              Référencement IA
            </span>
          </Link>

          <div className="flex items-center gap-2 md:gap-3">
            <Link
              to="/"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium text-foreground-600 hover:text-foreground-950 hover:bg-background-100 transition-colors whitespace-nowrap"
            >
              <i className="ri-arrow-left-line"></i>
              Accueil
            </Link>
            <Link
              to="/login"
              className="px-3 md:px-4 py-2 rounded-full text-sm font-medium text-foreground-700 hover:text-foreground-950 hover:bg-background-100 transition-colors whitespace-nowrap"
            >
              Se connecter
            </Link>
            <Link
              to="/referencement"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors"
            >
              <span className="hidden sm:inline">Créer mon compte</span>
              <span className="sm:hidden">S’inscrire</span>
              <i className="ri-arrow-right-line text-sm"></i>
            </Link>
          </div>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="relative w-full overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="https://readdy.ai/api/search-image?query=Abstract%20editorial%20composition%20of%20a%20soft%20geometric%20data%20mesh%20floating%20above%20warm%20sand%20beige%20surfaces%2C%20minimal%20luxury%20product%20photography%20for%20an%20artificial%20intelligence%20catalog%20platform%2C%20subtle%20amber%20and%20charcoal%20tones%2C%20very%20clean%20negative%20space%2C%20refined%20elegant%20and%20calm&width=1920&height=1080&seq=ref-ia-hero-01&orientation=landscape"
            alt=""
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-foreground-950/70"></div>
        </div>

        <div className="relative z-10 w-full max-w-6xl mx-auto px-4 md:px-6 py-16 md:py-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-[11px] font-semibold text-white/85">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-400"></span>
              </span>
              Référencement des sites partenaires
            </span>

            <h1 className="mt-5 text-3xl md:text-5xl font-heading font-bold text-white leading-[1.12]">
              Faites apparaître vos produits
              <br className="hidden sm:block" /> dans l’assistant IA de{' '}
              <span className="text-accent-300">Zifek</span>
            </h1>

            <p className="mt-5 text-sm md:text-base text-white/60 leading-relaxed max-w-xl">
              Quand un utilisateur cherche un produit, une prestation ou une réservation, l’assistant
              interroge aussi le catalogue des sites vérifiés. Vos fiches apparaissent dans la réponse,
              avec votre titre, votre prix, vos photos et un lien direct vers votre site.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                to="/referencement"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-white text-foreground-950 text-sm font-semibold whitespace-nowrap hover:bg-white/90 transition-colors"
              >
                Créer mon compte référenceur
                <i className="ri-arrow-right-line"></i>
              </Link>
              <a
                href="#comment-ca-marche"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full border border-white/25 text-white text-sm font-medium whitespace-nowrap hover:bg-white/10 transition-colors"
              >
                <i className="ri-play-circle-line text-base"></i>
                Comment ça marche
              </a>
            </div>

            <dl className="mt-10 grid grid-cols-3 gap-4 max-w-md">
              {[
                { v: '0 €', l: 'à l’inscription' },
                { v: `${DEFAULT_COMMISSION_PERCENT} %`, l: 'en mode pourcentage' },
                { v: '0', l: 'produit visible avant vérification' },
              ].map((item) => (
                <div key={item.l}>
                  <dt className="text-lg md:text-xl font-heading font-bold text-white">{item.v}</dt>
                  <dd className="text-[11px] text-white/45 leading-snug mt-0.5">{item.l}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* ── Bandeau de confiance ── */}
      <section className="border-b border-background-200/70 bg-background-100/60">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-foreground-600">
          <span className="inline-flex items-center gap-1.5">
            <i className="ri-shield-check-line text-primary-600"></i>
            Vérification du propriétaire du domaine
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="ri-database-2-line text-accent-600"></i>
            Catalogue synchronisé, aucun changement de vos tables
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="ri-links-line text-secondary-600"></i>
            API et serveur MCP fournis
          </span>
        </div>
      </section>

      {/* ── Comment ça marche ── */}
      <section id="comment-ca-marche" className="py-14 md:py-20">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-700 text-[11px] font-semibold">
              <i className="ri-route-line"></i>
              Le parcours complet
            </span>
            <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
              Quatre étapes, du premier clic à la première commande
            </h2>
            <p className="mt-3 text-sm text-foreground-600 leading-relaxed">
              Le référencement suit une seule règle : un site n’est jamais visible dans l’assistant avant
              d’avoir prouvé qu’il appartient bien à la personne qui l’inscrit.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            {STEPS.map((step) => (
              <div
                key={step.title}
                className="h-full rounded-lg border border-background-200/70 bg-background-50 p-4 md:p-5 flex flex-col"
              >
                <span className={`w-9 h-9 rounded-md ${step.tone} flex items-center justify-center mb-3`}>
                  <i className={`${step.icon} text-base`}></i>
                </span>
                <h3 className="text-sm font-heading font-semibold text-foreground-950 leading-snug">
                  {step.title}
                </h3>
                <p className="mt-1.5 text-xs text-foreground-600 leading-relaxed">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Ce qui circule ── */}
      <section className="py-14 md:py-20 bg-background-100/60">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold">
                <i className="ri-exchange-line"></i>
                Ce qui circule réellement
              </span>
              <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
                Zifek lit votre catalogue, puis vous renvoie les clients
              </h2>
              <p className="mt-3 text-sm text-foreground-600 leading-relaxed">
                L’assistant ne lit jamais directement votre base de données. Vous lui donnez une adresse
                sur votre site : il vient y chercher vos fiches, puis il vous transmet les commandes et
                les réservations par le même canal. Aucun accès à vos données personnelles n’est nécessaire.
              </p>

              <div className="mt-6 rounded-lg border border-background-200/70 bg-background-50 p-4">
                <p className="text-[11px] font-semibold text-foreground-900 flex items-center gap-1.5">
                  <i className="ri-download-cloud-2-line text-primary-600"></i>
                  Ce que Zifek lit chez vous
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {READS.map((label) => (
                    <span
                      key={label}
                      className="px-2.5 py-1 rounded-full bg-background-100 text-[11px] text-foreground-600"
                    >
                      {label}
                    </span>
                  ))}
                </div>

                <p className="mt-4 text-[11px] font-semibold text-foreground-900 flex items-center gap-1.5">
                  <i className="ri-upload-cloud-2-line text-accent-700"></i>
                  Ce que Zifek vous envoie
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SENDS.map((label) => (
                    <span
                      key={label}
                      className="px-2.5 py-1 rounded-full bg-accent-100/70 text-[11px] text-accent-900"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Aperçu de conversation */}
            <div className="rounded-xl border border-background-200/70 bg-background-50 overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-3 border-b border-background-200/70 bg-background-100/70">
                <span className="w-7 h-7 rounded-md bg-foreground-950 flex items-center justify-center">
                  <i className="ri-sparkling-2-line text-background-50 text-xs"></i>
                </span>
                <p className="text-xs font-semibold text-foreground-900">Assistant Zifek</p>
                <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-foreground-500">
                  <i className="ri-radar-line"></i>
                  catalogue partenaires
                </span>
              </div>

              <div className="p-4 space-y-3">
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-lg rounded-br-sm bg-secondary-100 px-3 py-2 text-xs text-secondary-900">
                    Je cherche une théière en fonte pour 4 personnes, livrable à Casablanca.
                  </p>
                </div>

                <div className="flex justify-start">
                  <div className="max-w-[90%] rounded-lg rounded-bl-sm bg-background-100 px-3 py-2.5">
                    <p className="text-xs text-foreground-700 leading-relaxed">
                      J’ai trouvé une fiche correspondante dans un site partenaire vérifié :
                    </p>
                    <div className="mt-2.5 rounded-md border border-background-200/70 bg-background-50 p-2.5">
                      <div className="flex items-start gap-2.5">
                        <span className="w-10 h-10 rounded-md bg-background-200/70 flex items-center justify-center flex-shrink-0">
                          <i className="ri-image-line text-foreground-400"></i>
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-foreground-950 truncate">
                            Théière en fonte émaillée · 1,2 L
                          </p>
                          <p className="text-[10px] text-foreground-500 mt-0.5">
                            Maison Partenaire · Casablanca
                          </p>
                          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-foreground-900">249 MAD</span>
                            <span className="px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[9px] font-semibold">
                              Site vérifié
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary-500 text-white text-[10px] font-semibold">
                          Voir la fiche
                          <i className="ri-arrow-right-up-line"></i>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-background-200/70 text-[10px] font-medium text-foreground-700">
                          Réserver
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-[10px] text-foreground-500">
                      Le clic est compté pour le partenaire, la commande lui est transmise.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Vérification ── */}
      <section className="py-14 md:py-20">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-8 lg:gap-14">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold">
                <i className="ri-shield-keyhole-line"></i>
                Vérification
              </span>
              <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
                Pourquoi nous vérifions chaque site
              </h2>
              <p className="mt-3 text-sm text-foreground-600 leading-relaxed">
                L’assistant recommande des commerces réels à de vrais clients. Nous devons donc être
                certains que la personne qui inscrit le site en est bien le propriétaire, et que les prix
                affichés sont les bons.
              </p>
              <p className="mt-3 text-xs text-foreground-500 leading-relaxed">
                Tant que la vérification n’est pas terminée, vous pouvez tout installer et tout tester en
                mode brouillon : rien n’est publié.
              </p>
            </div>

            <ol className="relative space-y-3 lg:pt-1">
              {VERIFICATION_STEPS.map((label, index) => (
                <li
                  key={label}
                  className="flex items-start gap-3 rounded-lg border border-background-200/70 bg-background-50 px-4 py-3"
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0 ${
                      index === VERIFICATION_STEPS.length - 1
                        ? 'bg-primary-500 text-white'
                        : 'bg-background-100 text-foreground-600'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs md:text-sm font-semibold text-foreground-900">{label}</p>
                    <p className="text-[11px] text-foreground-500 mt-0.5">
                      {index === 0 && 'Vous déclarez le site et une adresse e-mail de votre domaine.'}
                      {index === 1 && 'Le code part vers une adresse @votre-domaine, jamais vers une boîte générique.'}
                      {index === 2 && 'Vous saisissez le code reçu dans vos paramètres.'}
                      {index === 3 && 'L’équipe contrôle le site, les fiches et la cohérence des prix.'}
                      {index === 4 && 'Le badge de vérification s’active et vos fiches deviennent visibles.'}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── Profils acceptés ── */}
      <section className="py-14 md:py-20 bg-background-100/60">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background-50 text-foreground-700 text-[11px] font-semibold border border-background-200/70">
                <i className="ri-store-3-line"></i>
                Types d’activité
              </span>
              <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
                Un catalogue, quatre façons de vendre
              </h2>
            </div>
            <p className="text-xs md:text-sm text-foreground-600 max-w-sm leading-relaxed">
              Le type d’activité choisi à l’inscription détermine les fiches que l’assistant peut
              présenter : produits, services, logements ou réservations.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            {PROFILES.map((profile) => (
              <div
                key={profile.label}
                className="rounded-lg border border-background-200/70 bg-background-50 p-4 md:p-5"
              >
                <span className="w-9 h-9 rounded-md bg-background-100 flex items-center justify-center mb-3">
                  <i className={`${profile.icon} text-primary-700 text-base`}></i>
                </span>
                <p className="text-sm font-heading font-semibold text-foreground-950">{profile.label}</p>
                <p className="mt-1 text-xs text-foreground-600 leading-relaxed">{profile.text}</p>
              </div>
            ))}
          </div>

          <p className="mt-4 text-[11px] text-foreground-500">
            Les types d’activité ouverts au référencement sont définis par Zifek. Si le vôtre n’apparaît
            pas au moment de l’inscription, il n’est pas encore ouvert.
          </p>
        </div>
      </section>

      {/* ── Partenariat ── */}
      <section className="py-14 md:py-20">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="max-w-2xl mb-8">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-700 text-[11px] font-semibold">
              <i className="ri-hand-coin-line"></i>
              Partenariat
            </span>
            <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
              Deux modes, transparents, sans abonnement
            </h2>
            <p className="mt-3 text-sm text-foreground-600 leading-relaxed">
              La mise en relation est gratuite. Vous choisissez le mode qui correspond à votre activité,
              et le taux de commission reste piloté par Zifek.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PARTNERSHIP_MODES.map((mode, index) => (
              <div
                key={mode.value}
                className={`rounded-xl border p-5 md:p-6 ${
                  index === 0
                    ? 'border-primary-200 bg-primary-50/40'
                    : 'border-background-200/70 bg-background-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-9 h-9 rounded-md flex items-center justify-center ${
                      index === 0 ? 'bg-primary-100 text-primary-700' : 'bg-accent-100 text-accent-700'
                    }`}
                  >
                    <i className={`${mode.icon} text-base`}></i>
                  </span>
                  <div>
                    <p className="text-sm font-heading font-semibold text-foreground-950">{mode.label}</p>
                    <p className="text-[11px] text-foreground-500">
                      {index === 0 ? 'Mode par défaut' : `Taux de ${DEFAULT_COMMISSION_PERCENT} % par défaut`}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs md:text-sm text-foreground-600 leading-relaxed">
                  {mode.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg border border-background-200/70 bg-background-100/70 px-4 py-3">
            <p className="text-[11px] text-foreground-600 leading-relaxed">
              <i className="ri-information-line mr-1 text-accent-600"></i>
              Dans les deux modes, les ventes réalisées depuis l’application mobile Zifek sont
              commissionnées : le récapitulatif exact est visible dans votre espace, rubrique API.
            </p>
          </div>
        </div>
      </section>

      {/* ── Prérequis ── */}
      <section className="py-14 md:py-20 bg-background-100/60">
        <div className="max-w-6xl mx-auto px-4 md:px-6">
          <div className="rounded-xl border border-background-200/70 bg-background-50 p-5 md:p-8">
            <div className="flex flex-col lg:flex-row gap-6 lg:gap-10">
              <div className="lg:w-72 flex-shrink-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold">
                  <i className="ri-list-check-3"></i>
                  Avant de commencer
                </span>
                <h2 className="mt-4 text-xl md:text-2xl font-heading font-bold text-foreground-950 leading-tight">
                  Ce qu’il vous faut
                </h2>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 min-w-0">
                {[
                  'Un site en ligne avec des fiches consultables (produits, services ou réservations).',
                  'Une adresse e-mail sur votre propre domaine pour la vérification.',
                  'Une adresse sur votre site capable de renvoyer votre catalogue.',
                  'Un contact joignable (téléphone ou WhatsApp) pour la validation.',
                  'Des prix et des images à jour : ce sont eux que verront les clients.',
                  'Aucune compétence technique particulière pour l’inscription.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <i className="ri-checkbox-circle-line text-primary-600 text-base mt-0.5 flex-shrink-0"></i>
                    <span className="text-xs md:text-sm text-foreground-600 leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <ReferencementFaq />

      {/* ── CTA final ── */}
      <section className="py-14 md:py-20">
        <div className="max-w-5xl mx-auto px-4 md:px-6">
          <div className="rounded-2xl bg-foreground-950 px-6 py-10 md:px-12 md:py-14 text-center">
            <h2 className="text-2xl md:text-4xl font-heading font-bold text-white leading-tight max-w-2xl mx-auto">
              Votre catalogue mérite d’être trouvé,
              <br className="hidden sm:block" /> pas seulement visité
            </h2>
            <p className="mt-4 text-sm text-white/55 max-w-lg mx-auto leading-relaxed">
              Créez votre compte référenceur, décrivez votre site, puis laissez l’assistant IA Zifek
              présenter vos fiches aux clients qui cherchent exactement ce que vous vendez.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
              <Link
                to="/referencement"
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-white text-foreground-950 text-sm font-semibold whitespace-nowrap hover:bg-white/90 transition-colors"
              >
                S’inscrire au référencement
                <i className="ri-arrow-right-line"></i>
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full border border-white/25 text-white text-sm font-medium whitespace-nowrap hover:bg-white/10 transition-colors"
              >
                J’ai déjà un compte
              </Link>
            </div>
            <p className="mt-5 text-[11px] text-white/35">
              Aucun produit n’est publié avant la vérification du propriétaire du site.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-background-200/70">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-[11px] text-foreground-400">
            Zifek · Référencement des sites partenaires dans l’assistant IA
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/" className="text-[11px] text-foreground-500 hover:text-foreground-900 transition-colors">
              Accueil
            </Link>
            <Link to="/documentation" className="text-[11px] text-foreground-500 hover:text-foreground-900 transition-colors">
              Documentation
            </Link>
            <Link to="/api" className="text-[11px] text-foreground-500 hover:text-foreground-900 transition-colors">
              API
            </Link>
            <Link to="/referencement" className="text-[11px] text-foreground-500 hover:text-foreground-900 transition-colors">
              Inscription
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}