import { useTranslation } from 'react-i18next';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import { useHomepageContent } from '@/hooks/useHomepageContent';

export default function HowItWorks() {
  const { t } = useTranslation();
  const { content } = useHomepageContent();
  const steps = content.how_it_works;
  const { ref: sectionRef, isVisible } = useScrollReveal(0.15);

  const getColorClasses = (color: string) => {
    switch (color) {
      case 'primary':
        return {
          iconBg: 'bg-primary-100',
          iconText: 'text-primary-600',
          number: 'text-primary-200',
          border: 'border-primary-200/60',
          hoverBorder: 'group-hover:border-primary-300/70',
          dot: 'bg-primary-500',
        };
      case 'accent':
        return {
          iconBg: 'bg-accent-100',
          iconText: 'text-accent-600',
          number: 'text-accent-200',
          border: 'border-accent-200/60',
          hoverBorder: 'group-hover:border-accent-300/70',
          dot: 'bg-accent-500',
        };
      case 'secondary':
        return {
          iconBg: 'bg-secondary-100',
          iconText: 'text-secondary-600',
          number: 'text-secondary-200',
          border: 'border-secondary-200/60',
          hoverBorder: 'group-hover:border-secondary-300/70',
          dot: 'bg-secondary-500',
        };
      default:
        return {
          iconBg: 'bg-primary-100',
          iconText: 'text-primary-600',
          number: 'text-primary-200',
          border: 'border-primary-200/60',
          hoverBorder: 'group-hover:border-primary-300/70',
          dot: 'bg-primary-500',
        };
    }
  };

  return (
    <section
      id="how-it-works"
      ref={sectionRef as React.LegacyRef<HTMLElement>}
      className="relative py-12 md:py-16 bg-background-100/60 overflow-hidden"
    >
      <div className="w-full px-4 md:px-6 lg:px-10 max-w-7xl mx-auto relative z-10">
        <div
          className={`text-center mb-8 md:mb-10 transition-all duration-700 ${
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
          }`}
        >
          {steps.badge && (
            <span className="inline-block px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-xs font-semibold mb-5">
              {t('home.how.badge', { defaultValue: steps.badge })}
            </span>
          )}
          <h2 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950 mb-2">
            {t('home.how.title', { defaultValue: steps.title })}
          </h2>
          {steps.subtitle && (
            <p className="text-foreground-500 text-sm max-w-xl mx-auto">
              {t('home.how.subtitle', { defaultValue: steps.subtitle })}
            </p>
          )}
        </div>

        <div className="relative">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 md:gap-4 auto-rows-fr">
            {steps.items.map((step, index) => {
              const colors = getColorClasses(step.color);
              return (
                <div
                  key={step.number}
                  className={`group relative h-full flex flex-col rounded-lg bg-background-50 border ${colors.border} ${colors.hoverBorder} overflow-hidden hover:-translate-y-0.5 transition-all duration-300 cursor-default ${
                    isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
                  }`}
                  style={{ transitionDelay: `${index * 150}ms`, transitionDuration: '600ms' }}
                >
                  {/* illustration image */}
                  <div className="relative w-full h-28 md:h-32 overflow-hidden">
                    <img
                      src={step.image}
                      alt={step.title}
                      className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>

                  <div className="p-4 relative flex-1">
                    {/* step number */}
                    <div className="absolute top-2.5 right-3">
                      <span className={`text-2xl md:text-3xl font-bold font-heading ${colors.number} select-none`}>
                        {step.number}
                      </span>
                    </div>

                    {/* icon */}
                    <div
                      className={`relative z-10 w-9 h-9 rounded-lg ${colors.iconBg} flex items-center justify-center mb-2.5 transition-transform duration-300 group-hover:scale-105`}
                    >
                      <i className={`${step.icon} text-sm ${colors.iconText}`}></i>
                    </div>

                    {/* progress dot - mobile only */}


                    {/* content */}
                    <div className="relative z-10">
                      <h3 className="text-sm md:text-base font-bold font-heading text-foreground-950 mb-1.5 group-hover:text-foreground-900 transition-colors">
                        {t(`home.how.i${index}.title`, { defaultValue: step.title })}
                      </h3>
                      <p className="text-xs text-foreground-500 leading-relaxed line-clamp-4">
                        {t(`home.how.i${index}.desc`, { defaultValue: step.description })}
                      </p>
                    </div>
                  </div>

                  {/* bottom accent line */}
                  <div className={`absolute bottom-0 left-4 right-4 h-[2px] rounded-full bg-gradient-to-r ${step.color === 'primary' ? 'from-primary-400/50 to-transparent' : step.color === 'accent' ? 'from-accent-400/50 to-transparent' : 'from-secondary-400/50 to-transparent'} opacity-0 group-hover:opacity-100 transition-opacity duration-400`} />
                </div>
              );
            })}
          </div>
        </div>

        {/* bottom CTA hint */}
        {steps.footerHint && (
          <div
            className={`text-center mt-8 md:mt-10 transition-all duration-700 delay-500 ${
              isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
            }`}
          >
            <p className="text-foreground-400 text-sm flex items-center justify-center gap-2">
              <i className="ri-time-line"></i>
              {t('home.how.hint', { defaultValue: steps.footerHint })}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}