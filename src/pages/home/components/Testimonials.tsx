import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import { useHomepageContent } from '@/hooks/useHomepageContent';
import { useTestimonials } from '@/hooks/useTestimonials';
import { avatarOr } from '@/lib/defaultImages';

interface DisplayTestimonial {
  name: string;
  role: string;
  text: string;
  image: string;
  rating: number;
}

/**
 * Témoignages de la page d'accueil — carrousel.
 *
 * Source unique : les témoignages déposés depuis l'espace marchand puis
 * APPROUVÉS par le Super Admin (Dashboard → Témoignages). Aucun témoignage
 * de démonstration n'est affiché : si rien n'est validé, la section reste
 * masquée.
 */
export default function Testimonials() {
  const { t } = useTranslation();
  const { content } = useHomepageContent();
  const testimonials = content.testimonials;
  const { items: realTestimonials, loading } = useTestimonials(24);
  const { ref: sectionRef, isVisible } = useScrollReveal(0.1);
  const [index, setIndex] = useState(0);
  const [perView, setPerView] = useState(2);

  useEffect(() => {
    const update = () => setPerView(window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const display: DisplayTestimonial[] = useMemo(() => {
    if (realTestimonials.length > 0) {
      return realTestimonials.map((item) => ({
        name: item.name,
        role: [item.role, item.businessName].filter(Boolean).join(' · '),
        text: item.message,
        image: avatarOr(item.avatar),
        rating: item.rating,
      }));
    }
    // Aucun témoignage marchand validé : on affiche ceux rédigés par le
    // Super Admin dans Dashboard → Page d'accueil (même source de vérité).
    return testimonials.items.map((item) => ({
      name: item.name,
      role: item.role,
      text: item.text,
      image: item.image,
      rating: 5,
    }));
  }, [realTestimonials, testimonials.items]);

  const maxIndex = Math.max(0, display.length - perView);

  useEffect(() => {
    setIndex((value) => (value > maxIndex ? maxIndex : value));
  }, [maxIndex]);

  const go = useCallback(
    (dir: -1 | 1) => {
      setIndex((value) => {
        const next = value + dir;
        if (next < 0) return maxIndex;
        if (next > maxIndex) return 0;
        return next;
      });
    },
    [maxIndex],
  );

  // Défilement automatique doux, mis en pause au survol.
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || display.length <= perView) return undefined;
    const timer = window.setInterval(() => go(1), 6000);
    return () => window.clearInterval(timer);
  }, [paused, display.length, perView, go]);

  if (loading || display.length === 0) return null;

  return (
    <section
      id="testimonials"
      ref={sectionRef as React.LegacyRef<HTMLElement>}
      className="relative py-12 md:py-16 bg-background-100/60"
    >
      <div className="w-full px-4 md:px-6 lg:px-10 max-w-7xl mx-auto">
        <div
          className={`flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-6 md:mb-8 transition-all duration-700 ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
          }`}
        >
          <div className="max-w-xl">
            {testimonials.badge && (
              <span className="inline-block px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-xs font-semibold mb-4">
                {t('home.testi.badge', { defaultValue: testimonials.badge })}
              </span>
            )}
            <h2 className="text-lg md:text-2xl font-bold font-heading text-foreground-950 mb-1.5">
              {t('home.testi.title', { defaultValue: testimonials.title })}
            </h2>
            {testimonials.subtitle && (
              <p className="text-foreground-500 text-xs md:text-sm">
                {t('home.testi.subtitle', { defaultValue: testimonials.subtitle })}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Témoignages précédents"
              className="w-8 h-8 rounded-full border border-background-300/60 bg-background-50 flex items-center justify-center text-foreground-700 hover:bg-background-200/60 transition-colors cursor-pointer"
            >
              <i className="ri-arrow-left-line text-sm"></i>
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Témoignages suivants"
              className="w-8 h-8 rounded-full border border-background-300/60 bg-background-50 flex items-center justify-center text-foreground-700 hover:bg-background-200/60 transition-colors cursor-pointer"
            >
              <i className="ri-arrow-right-line text-sm"></i>
            </button>
          </div>
        </div>

        <div
          className={`overflow-hidden transition-all duration-700 ${isVisible ? 'opacity-100' : 'opacity-0'}`}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <div
            className="flex items-stretch transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${index * (100 / perView)}%)` }}
          >
            {display.map((item, i) => (
              <div
                key={`${item.name}-${i}`}
                className="flex-shrink-0 px-1.5 sm:px-2"
                style={{ width: `${100 / perView}%` }}
              >
                <article className="h-full rounded-lg bg-background-50 border border-background-200/70 p-4 flex flex-col">
                  <div className="flex items-center gap-0.5 mb-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <i
                        key={star}
                        className={`text-xs ${star <= item.rating ? 'ri-star-fill text-accent-500' : 'ri-star-line text-foreground-300'}`}
                      ></i>
                    ))}
                  </div>
                  <p className="text-xs text-foreground-600 leading-relaxed flex-1 line-clamp-5">
                    « {item.text} »
                  </p>
                  <div className="flex items-center gap-2.5 mt-3 pt-3 border-t border-background-200/60">
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
                      <img src={item.image} alt={item.name} className="w-full h-full object-cover object-top" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground-950 truncate">{item.name}</div>
                      {item.role && <div className="text-[10px] text-foreground-500 truncate">{item.role}</div>}
                    </div>
                  </div>
                </article>
              </div>
            ))}
          </div>
        </div>

        {/* Puces */}
        {maxIndex > 0 && (
          <div className="flex items-center justify-center gap-1.5 mt-6">
            {Array.from({ length: maxIndex + 1 }).map((_, dot) => (
              <button
                key={dot}
                type="button"
                onClick={() => setIndex(dot)}
                aria-label={`Aller au témoignage ${dot + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  dot === index ? 'w-6 bg-primary-500' : 'w-1.5 bg-background-300/80 hover:bg-background-300'
                }`}
              />
            ))}
          </div>
        )}

        <div className={`flex justify-center mt-6 transition-all duration-700 ${isVisible ? 'opacity-100' : 'opacity-0'}`}>
          <Link
            to="/temoignages"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold hover:bg-foreground-800 transition-colors cursor-pointer no-underline whitespace-nowrap"
          >
            <i className="ri-edit-2-line"></i>
            {t('home.testi.cta', { defaultValue: 'Laisser un témoignage' })}
            <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>
    </section>
  );
}