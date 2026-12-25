import { useState } from 'react';
import { Link } from 'react-router-dom';

const ITEMS = [
  {
    q: 'Est-ce que mes produits apparaissent dès l’inscription ?',
    a: 'Non. Vous pouvez tout installer et tout tester en brouillon immédiatement, mais aucune fiche n’apparaît dans l’assistant IA avant la vérification de votre site par Zifek.',
  },
  {
    q: 'Quels sites peuvent être référencés ?',
    a: 'Une boutique en ligne, un prestataire de services, un restaurant ou un hébergement. Il faut disposer d’un site avec des fiches (produits, services, réservations) et d’une adresse e-mail sur votre propre domaine pour la vérification.',
  },
  {
    q: 'Combien coûte le référencement ?',
    a: 'La création du compte et la mise en relation sont gratuites. Deux modes de partenariat existent : par lead (aucun frais sur les ventes) ou par pourcentage, avec un taux fixé par Zifek (4 % par défaut).',
  },
  {
    q: 'Faut-il changer mes tables ou mes colonnes ?',
    a: 'Non. Vous décrivez seulement une correspondance entre les champs Zifek (titre, prix, image, créneaux…) et vos propres champs. Votre organisation reste telle qu’elle est.',
  },
  {
    q: 'Que fait Zifek des commandes reçues ?',
    a: 'Zifek vous les transmet avec le client, le montant et le statut, puis vous renvoie les changements de statut. Les commissions sont calculées à partir de ces commandes réelles.',
  },
  {
    q: 'Et les réservations de créneaux ?',
    a: 'Si votre site expose des créneaux, l’assistant peut les proposer directement dans la conversation, puis envoyer la réservation chez vous et vous notifier immédiatement.',
  },
];

export default function ReferencementFaq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq-referencement" className="py-14 md:py-20 bg-background-100/60">
      <div className="max-w-5xl mx-auto px-4 md:px-6">
        <div className="max-w-xl mb-8 md:mb-10">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold">
            <i className="ri-question-answer-line"></i>
            Questions fréquentes
          </span>
          <h2 className="mt-4 text-2xl md:text-3xl font-heading font-bold text-foreground-950 leading-tight">
            Ce que les propriétaires de sites nous demandent le plus
          </h2>
        </div>

        <div className="space-y-2.5">
          {ITEMS.map((item, index) => {
            const isOpen = open === index;
            return (
              <div
                key={item.q}
                className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : index)}
                  aria-expanded={isOpen}
                  className="w-full flex items-start justify-between gap-4 px-4 md:px-5 py-4 text-left cursor-pointer hover:bg-background-100/60 transition-colors"
                >
                  <span className="text-sm font-semibold text-foreground-900 leading-snug">{item.q}</span>
                  <i
                    className={`${isOpen ? 'ri-subtract-line' : 'ri-add-line'} text-base text-primary-600 flex-shrink-0 mt-0.5`}
                  ></i>
                </button>
                {isOpen && (
                  <p className="px-4 md:px-5 pb-4 text-xs md:text-sm text-foreground-600 leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-8 rounded-lg border border-background-200/70 bg-background-50 p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs md:text-sm text-foreground-600">
            Une autre question sur votre cas précis ? Écrivez-nous depuis la page de contact du site.
          </p>
          <Link
            to="/referencement"
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
          >
            Créer mon compte
            <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>
    </section>
  );
}