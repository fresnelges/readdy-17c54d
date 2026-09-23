/**
 * useTranslationSync — synchronise i18next avec les traductions gérées en base.
 * À monter une seule fois (dans App) : couvre toute la plateforme.
 */
import { useEffect } from 'react';
import i18n from '@/i18n';
import { loadDbTranslations } from '@/lib/i18nDb';

export function useTranslationSync() {
  useEffect(() => {
    loadDbTranslations(i18n.language || 'fr');

    const handler = (e: Event) => {
      const lang = (e as CustomEvent<{ lang?: string }>).detail?.lang;
      if (lang) loadDbTranslations(lang);
    };
    window.addEventListener('lang-changed', handler);
    return () => window.removeEventListener('lang-changed', handler);
  }, []);
}

export default useTranslationSync;