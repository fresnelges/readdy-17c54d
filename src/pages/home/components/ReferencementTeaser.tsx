import { Link } from 'react-router-dom';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import { DEFAULT_COMMISSION_PERCENT } from '@/lib/referencement';

const POINTS = [
  { icon: 'ri-search-eye-line', title: 'Vos fiches dans les réponses IA', text: 'Prix, photos, description et lien direct vers votre site.' },
  { icon: 'ri-shield-check-line', title: 'Sites vérifiés uniquement', text: 'Le propriétaire du domaine est contrôlé avant publication.' },
  { icon: 'ri-line-chart-line', title: 'Résultats mesurables', text: 'Affichages, clics, mots-clés et commandes reçues.' },
];

export default function ReferencementTeaser() {
  const { ref, isVisible } = useScrollReveal(0.08);

  return (
    <section
      ref={ref as React.LegacyRef<HTMLElement>}
      className="relative py-14 md:py-20 bg-background-100/60 border-y border-background-200/60"
    >
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-10">
        <div
          className={`grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 lg:gap-14 items-center transition-all duration-700 ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
          }`}
        >
          {/* Texte + boutons */}
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold">
              <i className="ri-radar-line"></i>
              Référencement des sites
            </span>

            <h2 className="mt-4 text-2xl md:text-4xl font-heading font-bold text-foreground-950 leading-[1.15]">
              Vous avez déjà un site ?
              <br className="hidden sm:block" /> Faites-le{' '}
              <span className="text-primary-600">recommander</span> par l’IA
            </h2>

            <p className="mt-4 text-sm md:text-base text-foreground-600 leading-relaxed max-w-xl">
              L’assistant IA de Zifek ne se contente pas des boutiques créées ici : il interroge aussi le
              catalogue des sites partenaires vérifiés. Vos produits, services, logements et créneaux de
              réservation apparaissent dans ses réponses, avec vos vrais prix et un lien vers votre site.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 md:gap-3">
              {POINTS.map((point) => (
                <div
                  key={point.title}
                  className="rounded-lg border border-background-200/70 bg-background-50 p-3"
                >
                  <i className={`${point.icon} text-primary-600 text-sm`}></i>
                  <p className="mt-1.5 text-[11px] font-semibold text-foreground-900 leading-snug">
                    {point.title}
                  </p>
                  <p className="mt-0.5 text-[10px] text-foreground-500 leading-relaxed">{point.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                to="/referencement-ia"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
              >
                Découvrir le référencement
                <i className="ri-arrow-right-line"></i>
              </Link>
              <Link
                to="/referencement"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-background-300/70 bg-background-50 text-foreground-800 text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors"
              >
                <i className="ri-user-add-line"></i>
                Créer mon compte référenceur
              </Link>
            </div>

            <p className="mt-3 text-[11px] text-foreground-500">
              Gratuit à l’inscription · Aucun produit publié avant vérification ·{' '}
              {DEFAULT_COMMISSION_PERCENT} % en mode pourcentage
            </p>
          </div>

          {/* Aperçu visuel */}
          <div className="rounded-xl border border-background-200/70 bg-background-50 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-background-200/70">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-md bg-foreground-950 flex items-center justify-center flex-shrink-0">
                  <i className="ri-sparkling-2-line text-background-50 text-xs"></i>
                </span>
                <p className="text-[11px] font-semibold text-foreground-900 truncate">
                  Assistant Zifek · recherche produit
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[9px] font-semibold whitespace-nowrap">
                Site vérifié
              </span>
            </div>

            <div className="p-4 space-y-3 bg-background-100/40">
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-lg rounded-br-sm bg-secondary-100 px-3 py-2 text-[11px] text-secondary-900">
                  Un hébergement à Marrakech pour 4 personnes, disponible ce week-end ?
                </p>
              </div>

              <div className="flex justify-start">
                <div className="max-w-[92%] rounded-lg rounded-bl-sm bg-background-50 border border-background-200/70 px-3 py-2.5">
                  <p className="text-[11px] text-foreground-600 leading-relaxed">
                    Deux partenaires vérifiés ont des disponibilités à ces dates :
                  </p>
                  <div className="mt-2 space-y-2">
                    {[
                      { title: 'Riad Dar Yasmine · 2 chambres', meta: 'Médina · 4 pers. · annulation 72 h', price: '1 250 MAD' },
                      { title: 'Villa Oliva · appartement 2 pièces', meta: 'Guéliz · 4 pers. · créneaux ouverts', price: '980 MAD' },
                    ].map((row) => (
                      <div
                        key={row.title}
                        className="flex items-center gap-2.5 rounded-md border border-background-200/70 bg-background-50 p-2"
                      >
                        <span className="w-9 h-9 rounded-md bg-background-100 flex items-center justify-center flex-shrink-0">
                          <i className="ri-hotel-bed-line text-foreground-400 text-sm"></i>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-semibold text-foreground-950 truncate">{row.title}</p>
                          <p className="text-[9px] text-foreground-500 truncate">{row.meta}</p>
                        </div>
                        <span className="text-[10px] font-semibold text-foreground-900 whitespace-nowrap">
                          {row.price}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-accent-500 text-white text-[9px] font-semibold">
                      Réserver
                      <i className="ri-calendar-check-line"></i>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-background-200/70 text-[9px] font-medium text-foreground-700">
                      Voir le site
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                <i className="ri-links-line text-foreground-400 text-xs"></i>
                <p className="text-[10px] text-foreground-500">
                  Chaque clic et chaque commande sont renvoyés au partenaire.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}