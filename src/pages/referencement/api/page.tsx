import { Link } from 'react-router-dom';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import DatabaseSection from '@/pages/referencement/api/components/DatabaseSection';
import ApiCodeSection from '@/pages/referencement/api/components/ApiCodeSection';
import SiteAddressTest from '@/pages/referencement/api/components/SiteAddressTest';
import DraftSection from '@/pages/referencement/api/components/DraftSection';
import CommissionSection from '@/pages/referencement/api/components/CommissionSection';
import PartnerActivitySection from '@/pages/referencement/api/components/PartnerActivitySection';
import PromoRoutesSection from '@/pages/referencement/api/components/PromoRoutesSection';
import NewRoutesSection from '@/pages/referencement/api/components/NewRoutesSection';

const READ_ITEMS = ['Titre', 'Description', 'Prix', 'Stock', 'Photos', 'Ville et pays', 'Créneaux', 'Lien de la fiche'];
const SEND_ITEMS = ['Nouvelle commande', 'Changement de statut', 'Annulation demandée', 'Nouvelle réservation', 'Visite venue du chat', 'Clic sur une fiche', 'Mot-clé recherché'];

export default function ReferencementApiPage() {
  const { site } = useReferencementSite();

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-heading font-bold text-foreground-950">Brancher mon site</h1>
          <p className="text-sm text-foreground-600 mt-1">
            Trois étapes, sans jargon. Vous copiez, vous collez, c’est terminé.
          </p>
        </div>
        <Link
          to="/referencement/parametres"
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors"
        >
          <i className="ri-settings-3-line"></i>
          Vérifier mon statut
        </Link>
      </div>

      {/* Vue d'ensemble */}
      <section className="bg-background-100 rounded-xl p-4 md:p-6">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-md bg-background-50 flex items-center justify-center flex-shrink-0">
            <i className="ri-route-line text-primary-700 text-base"></i>
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground-950">Comment ça marche, en clair</h2>
            <p className="text-xs text-foreground-600 mt-1">
              L’assistant IA de Zifek ne lit jamais directement votre base. Vous lui donnez une
              <strong className="font-semibold"> adresse</strong> sur votre site, il vient y chercher vos
              articles, et il vous renvoie les actions des clients au même endroit.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg bg-background-50 p-3">
            <span className="inline-flex w-5 h-5 rounded-full bg-primary-100 text-primary-800 items-center justify-center text-[10px] font-bold">
              1
            </span>
            <p className="text-[11px] font-semibold text-foreground-900 mt-1.5">Créer les tables</p>
            <p className="text-[11px] text-foreground-600 mt-0.5">Un script à exécuter une fois.</p>
          </div>
          <div className="rounded-lg bg-background-50 p-3">
            <span className="inline-flex w-5 h-5 rounded-full bg-accent-100 text-accent-900 items-center justify-center text-[10px] font-bold">
              2
            </span>
            <p className="text-[11px] font-semibold text-foreground-900 mt-1.5">Créer la page API</p>
            <p className="text-[11px] text-foreground-600 mt-0.5">Un fichier, quatre technologies au choix.</p>
          </div>
          <div className="rounded-lg bg-background-50 p-3">
            <span className="inline-flex w-5 h-5 rounded-full bg-secondary-100 text-secondary-900 items-center justify-center text-[10px] font-bold">
              3
            </span>
            <p className="text-[11px] font-semibold text-foreground-900 mt-1.5">Tester en brouillon</p>
            <p className="text-[11px] text-foreground-600 mt-0.5">Rien n’est visible avant votre publication.</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
            <p className="text-[11px] font-semibold text-foreground-900 flex items-center gap-1.5">
              <i className="ri-download-cloud-2-line text-primary-600"></i>
              Ce que Zifek lit chez vous
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {READ_ITEMS.map((label) => (
                <span key={label} className="px-2 py-0.5 rounded-full bg-background-100 text-[10px] text-foreground-600">
                  {label}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
            <p className="text-[11px] font-semibold text-foreground-900 flex items-center gap-1.5">
              <i className="ri-upload-cloud-2-line text-accent-700"></i>
              Ce que Zifek vous envoie
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SEND_ITEMS.map((label) => (
                <span key={label} className="px-2 py-0.5 rounded-full bg-background-100 text-[10px] text-foreground-600">
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {site && site.status !== 'verified' && (
          <p className="mt-4 text-[11px] text-foreground-600 bg-background-50 rounded-lg p-3">
            <i className="ri-information-line mr-1"></i>
            Votre site n’est pas encore vérifié : vous pouvez tout installer et tout tester en brouillon
            dès maintenant. Seule la publication attendra le feu vert de Zifek.
          </p>
        )}
      </section>

      <DatabaseSection />
      <ApiCodeSection />
      <SiteAddressTest />
      <CommissionSection />
      <PartnerActivitySection />
      <PromoRoutesSection />
      <NewRoutesSection />
      <DraftSection />

      <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
        <h3 className="text-sm font-semibold text-foreground-950">Besoin d’aller plus loin ?</h3>
        <p className="text-xs text-foreground-600 mt-1">
          Pour les développeurs : correspondance manuelle des champs, test sans publication, lecture
          automatique de votre catalogue, journal des imports et serveur MCP.
        </p>
        <Link
          to="/referencement/parametres"
          className="inline-flex items-center gap-1.5 mt-3 text-xs font-semibold text-primary-700 hover:text-primary-800"
        >
          Ouvrir la connexion avancée
          <i className="ri-arrow-right-line"></i>
        </Link>
      </section>
    </div>
  );
}