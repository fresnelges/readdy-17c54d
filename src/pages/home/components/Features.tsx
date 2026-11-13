import { useTranslation } from 'react-i18next';
import { useScrollReveal } from '@/hooks/useScrollReveal';
import { useHomepageContent } from '@/hooks/useHomepageContent';

function TitleWithBreaks({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i, arr) => (
        <span key={i}>
          {line}
          {i < arr.length - 1 && <br />}
        </span>
      ))}
    </>
  );
}

export default function Features() {
  const { t } = useTranslation();
  const { content } = useHomepageContent();
  const features = content.features;
  const { ref: sectionRef, isVisible } = useScrollReveal(0.1);

  const colorClass = (color: string) => {
    switch (color) {
      case 'accent':
        return { bg: 'bg-accent-100 text-accent-700', border: 'group-hover:border-accent-300/50' };
      case 'secondary':
        return { bg: 'bg-secondary-100 text-secondary-700', border: 'group-hover:border-secondary-300/50' };
      default:
        return { bg: 'bg-primary-100 text-primary-700', border: 'group-hover:border-primary-300/50' };
    }
  };

  return (
    <section
      id="features"
      ref={sectionRef as React.LegacyRef<HTMLElement>}
      className="relative py-12 md:py-16 bg-background-50"
    >
      <div className="w-full px-4 md:px-6 lg:px-10 max-w-7xl mx-auto">
        <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end gap-4 mb-7 md:mb-10">
          <div className="max-w-lg">
            {features.badge && (
              <span className="inline-block px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-xs font-semibold mb-5">
                {t('home.features.badge', { defaultValue: features.badge })}
              </span>
            )}
            <h2 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950 leading-[1.15]">
              <TitleWithBreaks text={t('home.features.title', { defaultValue: features.title })} />
            </h2>
          </div>
          {features.subtitle && (
            <p className="text-foreground-500 text-sm max-w-md leading-relaxed lg:pb-1">
              {t('home.features.subtitle', { defaultValue: features.subtitle })}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4 auto-rows-fr">
          {features.items.map((feature, index) => {
            const colors = colorClass(feature.color);
            return (
              <div
                key={index}
                className={`group h-full flex flex-col p-4 rounded-lg bg-background-50 border border-background-200/70 ${colors.border} hover:-translate-y-0.5 transition-all duration-300 cursor-pointer ${
                  isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
                }`}
                style={{ transitionDelay: `${index * 80}ms`, transitionDuration: '600ms' }}
              >
                <div
                  className={`w-9 h-9 rounded-lg ${colors.bg} flex items-center justify-center mb-2.5 transition-transform duration-300 group-hover:scale-105`}
                >
                  <i className={`${feature.icon} text-sm`}></i>
                </div>
                <h3 className="text-sm font-semibold font-heading text-foreground-950 mb-1.5">
                  {t(`home.features.i${index}.title`, { defaultValue: feature.title })}
                </h3>
                <p className="text-foreground-500 text-xs leading-relaxed line-clamp-3">
                  {t(`home.features.i${index}.desc`, { defaultValue: feature.description })}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}