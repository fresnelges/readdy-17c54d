import { useState } from 'react';
import CodeBlock from '@/pages/referencement/api/components/CodeBlock';
import {
  buildPartnerSchema,
  schemaFileName,
  SQL_DIALECTS,
  type SqlDialect,
} from '@/lib/partnerSql';

export default function DatabaseSection() {
  const [dialect, setDialect] = useState<SqlDialect>('mysql');
  const code = buildPartnerSchema(dialect);
  const option = SQL_DIALECTS.find((entry) => entry.value === dialect);

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-primary-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-database-2-line text-primary-700 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Étape 1 · Les tables qui reçoivent les informations</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Choisissez votre base de données, copiez le script, collez-le dans votre outil (phpMyAdmin,
            PgAdmin…) et exécutez-le une fois. Cela crée les tables où arriveront les commandes,
            réservations, visites et mots-clés envoyés par Zifek.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full w-full sm:w-auto overflow-x-auto">
          {SQL_DIALECTS.map((entry) => (
            <button
              key={entry.value}
              type="button"
              onClick={() => setDialect(entry.value)}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                dialect === entry.value
                  ? 'bg-background-50 text-foreground-950'
                  : 'text-foreground-600 hover:text-foreground-900'
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {option && <span className="text-[11px] text-foreground-500">{option.hint}</span>}
      </div>

      <div className="mt-4">
        <CodeBlock
          title="Script des tables"
          description="Aucune donnée existante n’est touchée : le script crée seulement les tables manquantes."
          badge={option?.label}
          code={code}
          filename={schemaFileName(dialect)}
          maxHeight="max-h-80"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-lg bg-background-100 p-3">
          <p className="text-[11px] font-semibold text-foreground-900">Vous n’utilisez pas de base ?</p>
          <p className="text-[11px] text-foreground-600 mt-1">
            Prenez le modèle <strong className="font-semibold">HTML</strong> à l’étape 2 : il fonctionne
            sans base de données et sans serveur.
          </p>
        </div>
        <div className="rounded-lg bg-background-100 p-3">
          <p className="text-[11px] font-semibold text-foreground-900">Vous avez déjà vos tables ?</p>
          <p className="text-[11px] text-foreground-600 mt-1">
            Gardez-les. Ces tables-ci servent uniquement à recevoir ce que Zifek vous envoie, jamais à
            remplacer vos produits.
          </p>
        </div>
      </div>
    </section>
  );
}