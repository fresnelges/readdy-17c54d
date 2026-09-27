import { useMemo } from 'react';
import { findInvalidThemeTags } from '@/lib/themeTagValidation';

interface ThemeTagGuardProps {
  content: string;
}

/**
 * Avertit le concepteur du thème lorsque le contenu HTML contient des balises
 * {{...}} inconnues ou mal orthographiées, avec une suggestion de correction.
 * N'affiche rien quand tout est valide.
 */
export default function ThemeTagGuard({ content }: ThemeTagGuardProps) {
  const invalid = useMemo(() => findInvalidThemeTags(content), [content]);

  if (invalid.length === 0) return null;

  return (
    <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <i className="ri-alert-line text-amber-600 mt-0.5 flex-shrink-0"></i>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-amber-800">
            {invalid.length} balise{invalid.length > 1 ? 's' : ''} invalide{invalid.length > 1 ? 's' : ''} détectée{invalid.length > 1 ? 's' : ''}
          </p>
          <ul className="mt-1.5 space-y-1">
            {invalid.map((t) => (
              <li key={t.name} className="text-[11px] text-amber-800 flex flex-wrap items-center gap-1.5">
                <code className="font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">{`{{${t.name}}}`}</code>
                {t.count > 1 && <span className="text-amber-600">×{t.count}</span>}
                {t.suggestion ? (
                  <span className="flex items-center gap-1">
                    <i className="ri-arrow-right-line text-amber-500"></i>
                    essayez
                    <code className="font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">{`{{${t.suggestion}}}`}</code>
                  </span>
                ) : (
                  <span className="text-amber-600">balise inconnue — consultez la référence des balises</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-amber-600 mt-2">
            Une balise inconnue s&apos;affichera vide sur le site public.
          </p>
        </div>
      </div>
    </div>
  );
}