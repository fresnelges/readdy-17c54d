import { CANONICAL_FIELDS } from '@/lib/referencement';

interface MappingBuilderProps {
  mapping: Record<string, string>;
  onChange: (mapping: Record<string, string>) => void;
  detected: string[];
  paths: string[];
}

export default function MappingBuilder({ mapping, onChange, detected, paths }: MappingBuilderProps) {
  const update = (key: string, value: string) => {
    const next = { ...mapping };
    if (value.trim()) next[key] = value.trim();
    else delete next[key];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="hidden md:grid grid-cols-12 gap-3 px-1 text-[11px] uppercase tracking-wide text-foreground-400">
        <span className="col-span-4">Champ Zifek</span>
        <span className="col-span-6">Chemin chez vous</span>
        <span className="col-span-2 text-right">État</span>
      </div>

      {CANONICAL_FIELDS.map((field) => {
        const value = mapping[field.key] || '';
        const isDetected = detected.includes(field.key) && Boolean(value);
        return (
          <div
            key={field.key}
            className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center py-2 border-t border-background-200/60"
          >
            <div className="md:col-span-4 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm text-foreground-900 truncate">{field.label}</span>
                {field.required && <span className="text-accent-600 text-xs">*</span>}
              </div>
              <span className="text-[10px] uppercase tracking-wide text-foreground-400">{field.type}</span>
            </div>

            <div className="md:col-span-6 min-w-0">
              <input
                value={value}
                onChange={(event) => update(field.key, event.target.value)}
                list={paths.length > 0 ? `paths-${field.key}` : undefined}
                placeholder={field.key === 'title' ? 'ex. nom_produit' : 'facultatif'}
                className="w-full min-w-0 h-9 box-border px-2.5 rounded-md border border-background-200/70 bg-background-50 font-mono text-[11px] text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
              />
              {paths.length > 0 && (
                <datalist id={`paths-${field.key}`}>
                  {paths.map((path) => (
                    <option key={path} value={path} />
                  ))}
                </datalist>
              )}
            </div>

            <div className="md:col-span-2 flex md:justify-end">
              {value ? (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                    isDetected
                      ? 'bg-primary-100 text-primary-800'
                      : 'bg-secondary-100 text-secondary-900'
                  }`}
                >
                  <i className={isDetected ? 'ri-sparkling-line' : 'ri-pencil-line'}></i>
                  {isDetected ? 'Détecté' : 'Manuel'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-background-100 text-foreground-400">
                  Vide
                </span>
              )}
            </div>
          </div>
        );
      })}

      <p className="text-[11px] text-foreground-500 pt-2">
        Les chemins imbriqués et les listes sont acceptés : <code className="font-mono">adresse.ville</code>,
        <code className="mx-1 font-mono">photos[0].url</code>,
        <code className="font-mono">photos[*].url</code>.
      </p>
    </div>
  );
}