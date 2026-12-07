import type { DataRecordModuleProps } from '@/components/feature/DataRecordModule';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Espace Association (typecompte = 80)
// Chaque section regroupe un ou plusieurs modules de gestion.
// ─────────────────────────────────────────────────────────────

export type AssocModuleConfig = Omit<DataRecordModuleProps, 'ownerId'>;

export interface AssocSection {
  key: string;
  label: string;
  short: string;
  icon: string;
  title: string;
  description: string;
  modules: AssocModuleConfig[];
  /** Affiche le résumé financier (cotisations / dépenses / solde). */
  finance?: boolean;
  /** Affiche le panneau « accès & sécurité ». */
  security?: boolean;
}

const MEMBER_STATUS = {
  actif: { label: 'Actif', className: 'bg-accent-100 text-accent-900' },
  en_attente: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900' },
  suspendu: { label: 'Suspendu', className: 'bg-red-100 text-red-700' },
  expire: { label: 'Expiré', className: 'bg-background-200/70 text-foreground-700' },
};

const orgFields = [
  { key: 'name', label: 'Nom de l’organe', required: true, placeholder: 'Ex : Bureau exécutif' },
  { key: 'kind', label: 'Type', type: 'select' as const, options: ['assemblee', 'bureau', 'conseil', 'commission'], defaultValue: 'bureau' },
  { key: 'president', label: 'Responsable' },
  { key: 'mandate_start', label: 'Début du mandat', type: 'date' as const },
  { key: 'mandate_end', label: 'Fin du mandat', type: 'date' as const },
  { key: 'description', label: 'Missions et attributions', type: 'textarea' as const, full: true },
];

export const ASSOC_SECTIONS: AssocSection[] = [
  {
    key: 'organigramme',
    label: 'Organigramme',
    short: 'Organigramme',
    icon: 'ri-organization-chart',
    title: 'Organigramme',
    description: 'Structure hiérarchique de l’association, publiée sur votre site public.',
    modules: [],
  },
  {
    key: 'affiliation',
    label: 'Affiliation',
    short: 'Affiliation',
    icon: 'ri-links-line',
    title: 'Affiliation',
    description: 'Rejoindre un commerce partenaire et valider les comptes affiliés.',
    modules: [],
  },
  {
    key: 'gouvernance',
    label: 'Gouvernance & organisation',
    short: 'Gouvernance',
    icon: 'ri-government-line',
    title: 'Gouvernance & organisation',
    description: 'Organes, mandats, hiérarchie et décisions de l’association.',
    modules: [
      {
        table: 'assoc_organs',
        title: 'Organes & organigramme',
        description: 'Assemblée, bureau, conseil et commissions, avec leurs responsables et mandats.',
        icon: 'ri-organization-chart',
        fields: orgFields,
        columns: [
          { key: 'name', label: 'Organe' },
          { key: 'kind', label: 'Type', format: 'badge' },
          { key: 'president', label: 'Responsable' },
          { key: 'mandate_end', label: 'Fin de mandat', format: 'date' },
        ],
        badgeMap: {
          assemblee: { label: 'Assemblée', className: 'bg-primary-100 text-primary-800' },
          bureau: { label: 'Bureau', className: 'bg-accent-100 text-accent-900' },
          conseil: { label: 'Conseil', className: 'bg-secondary-100 text-secondary-900' },
          commission: { label: 'Commission', className: 'bg-background-200/70 text-foreground-700' },
        },
        emptyHint: 'Ajoutez les organes de votre association (assemblée, bureau, conseil…).',
        searchKeys: ['name', 'president', 'kind'],
      },
      {
        table: 'assoc_resolutions',
        title: 'Résolutions & motions',
        description: 'Suivi de l’adoption et des votes des décisions.',
        icon: 'ri-file-shield-2-line',
        fields: [
          { key: 'title', label: 'Intitulé de la résolution', required: true, full: true },
          { key: 'status', label: 'Statut', type: 'select', options: ['en_cours', 'adoptee', 'rejetee'], defaultValue: 'en_cours' },
          { key: 'decided_at', label: 'Date de décision', type: 'date' },
          { key: 'votes_for', label: 'Voix pour', type: 'number' },
          { key: 'votes_against', label: 'Voix contre', type: 'number' },
          { key: 'body', label: 'Texte de la résolution', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'title', label: 'Résolution' },
          { key: 'status', label: 'Statut', format: 'badge' },
          { key: 'votes_for', label: 'Pour' },
          { key: 'votes_against', label: 'Contre' },
          { key: 'decided_at', label: 'Décidée le', format: 'date' },
        ],
        badgeMap: {
          en_cours: { label: 'En cours', className: 'bg-secondary-100 text-secondary-900' },
          adoptee: { label: 'Adoptée', className: 'bg-accent-500 text-background-50' },
          rejetee: { label: 'Rejetée', className: 'bg-red-100 text-red-700' },
        },
        emptyHint: 'Consignez ici les résolutions et motions adoptées.',
        searchKeys: ['title', 'body', 'status'],
      },
    ],
  },
  {
    key: 'membres',
    label: 'Membres & structures',
    short: 'Membres',
    icon: 'ri-team-line',
    title: 'Membres & structures',
    description: 'Base des membres, affiliations, adhésions et renouvellements.',
    modules: [
      {
        table: 'assoc_members',
        title: 'Répertoire des membres',
        description: 'Membres, organisations affiliées, statuts et renouvellements.',
        icon: 'ri-contacts-book-2-line',
        fields: [
          { key: 'full_name', label: 'Nom complet / organisation', required: true, full: true },
          { key: 'email', label: 'E-mail', type: 'email' },
          { key: 'phone', label: 'Téléphone', type: 'tel' },
          { key: 'member_type', label: 'Catégorie', type: 'select', options: ['membre', 'affilie', 'organisation', 'honoraire'], defaultValue: 'membre' },
          { key: 'role', label: 'Rôle / fonction' },
          { key: 'status', label: 'Statut', type: 'select', options: ['actif', 'en_attente', 'suspendu', 'expire'], defaultValue: 'actif' },
          { key: 'joined_at', label: 'Adhésion le', type: 'date' },
          { key: 'renewal_date', label: 'Renouvellement le', type: 'date' },
          { key: 'city', label: 'Ville' },
          { key: 'notes', label: 'Notes', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'full_name', label: 'Membre' },
          { key: 'member_type', label: 'Catégorie', format: 'badge' },
          { key: 'role', label: 'Rôle' },
          { key: 'status', label: 'Statut', format: 'badge' },
          { key: 'renewal_date', label: 'Renouvellement', format: 'date' },
        ],
        badgeMap: { ...MEMBER_STATUS, membre: { label: 'Membre', className: 'bg-primary-100 text-primary-800' }, affilie: { label: 'Affilié', className: 'bg-secondary-100 text-secondary-900' }, organisation: { label: 'Organisation', className: 'bg-accent-100 text-accent-900' }, honoraire: { label: 'Honoraire', className: 'bg-background-200/70 text-foreground-700' } },
        emptyHint: 'Ajoutez vos premiers membres ou organisations affiliées.',
        searchKeys: ['full_name', 'email', 'phone', 'role', 'city'],
      },
    ],
  },
  {
    key: 'administration',
    label: 'Gestion administrative',
    short: 'Administration',
    icon: 'ri-survey-line',
    title: 'Gestion administrative',
    description: 'Assemblées générales et réunions : convocations, ordres du jour, présences et procès-verbaux.',
    modules: [
      {
        table: 'assoc_meetings',
        title: 'AG & réunions',
        description: 'Convocations, ordres du jour, feuilles de présence et PV archivés.',
        icon: 'ri-calendar-check-line',
        fields: [
          { key: 'title', label: 'Objet de la réunion', required: true, full: true },
          { key: 'meeting_type', label: 'Type', type: 'select', options: ['age', 'reunion', 'bureau', 'conseil', 'commission'], defaultValue: 'reunion' },
          { key: 'status', label: 'Statut', type: 'select', options: ['convocation', 'tenue', 'archive'], defaultValue: 'convocation' },
          { key: 'scheduled_at', label: 'Date et heure', type: 'datetime' },
          { key: 'location', label: 'Lieu' },
          { key: 'attendance_count', label: 'Présents', type: 'number' },
          { key: 'agenda', label: 'Ordre du jour', type: 'textarea', full: true },
          { key: 'minutes', label: 'Procès-verbal', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'title', label: 'Réunion' },
          { key: 'meeting_type', label: 'Type', format: 'badge' },
          { key: 'scheduled_at', label: 'Date', format: 'datetime' },
          { key: 'attendance_count', label: 'Présents' },
          { key: 'status', label: 'Statut', format: 'badge' },
        ],
        badgeMap: {
          age: { label: 'AG', className: 'bg-primary-100 text-primary-800' },
          reunion: { label: 'Réunion', className: 'bg-secondary-100 text-secondary-900' },
          bureau: { label: 'Bureau', className: 'bg-accent-100 text-accent-900' },
          conseil: { label: 'Conseil', className: 'bg-background-200/70 text-foreground-700' },
          commission: { label: 'Commission', className: 'bg-background-200/70 text-foreground-700' },
          convocation: { label: 'Convocation', className: 'bg-secondary-100 text-secondary-900' },
          tenue: { label: 'Tenue', className: 'bg-accent-500 text-background-50' },
          archive: { label: 'Archivée', className: 'bg-background-200/70 text-foreground-700' },
        },
        emptyHint: 'Planifiez votre première assemblée générale ou réunion.',
        searchKeys: ['title', 'agenda', 'minutes', 'location'],
      },
    ],
  },
  {
    key: 'finances',
    label: 'Finances & trésorerie',
    short: 'Finances',
    icon: 'ri-wallet-3-line',
    title: 'Finances & trésorerie',
    description: 'Cotisations, contributions, budgets, dépenses et justificatifs.',
    finance: true,
    modules: [
      {
        table: 'assoc_finances',
        title: 'Cotisations & dépenses',
        description: 'Chaque ligne est justifiable et validable par le trésorier.',
        icon: 'ri-money-dollar-circle-line',
        fields: [
          { key: 'label', label: 'Libellé', required: true, full: true },
          { key: 'kind', label: 'Nature', type: 'select', options: ['cotisation', 'contribution', 'subvention', 'depense'], defaultValue: 'cotisation' },
          { key: 'amount', label: 'Montant', type: 'number', required: true },
          { key: 'category', label: 'Catégorie budgétaire' },
          { key: 'entry_date', label: 'Date', type: 'date' },
          { key: 'receipt_url', label: 'Justificatif (URL)', type: 'url', full: true },
          { key: 'validated', label: 'Validé par le trésorier', type: 'checkbox' },
        ],
        columns: [
          { key: 'label', label: 'Libellé' },
          { key: 'kind', label: 'Nature', format: 'badge' },
          { key: 'amount', label: 'Montant', format: 'money' },
          { key: 'entry_date', label: 'Date', format: 'date' },
          { key: 'validated', label: 'Validé', format: 'boolean' },
        ],
        badgeMap: {
          cotisation: { label: 'Cotisation', className: 'bg-accent-100 text-accent-900' },
          contribution: { label: 'Contribution', className: 'bg-accent-100 text-accent-900' },
          subvention: { label: 'Subvention', className: 'bg-primary-100 text-primary-800' },
          depense: { label: 'Dépense', className: 'bg-secondary-100 text-secondary-900' },
        },
        emptyHint: 'Enregistrez une cotisation, une subvention ou une dépense.',
        searchKeys: ['label', 'category', 'kind'],
      },
    ],
  },
  {
    key: 'communication',
    label: 'Communication',
    short: 'Communication',
    icon: 'ri-megaphone-line',
    title: 'Communication interne et externe',
    description: 'Annonces officielles, circulaires et notes administratives.',
    modules: [
      {
        table: 'assoc_announcements',
        title: 'Annonces & circulaires',
        description: 'Publiez une annonce et choisissez son canal de diffusion.',
        icon: 'ri-notification-3-line',
        fields: [
          { key: 'title', label: 'Titre', required: true, full: true },
          { key: 'audience', label: 'Destinataires', type: 'select', options: ['tous', 'membres', 'bureau', 'partenaires', 'public'], defaultValue: 'tous' },
          { key: 'channel', label: 'Canal', type: 'select', options: ['app', 'email', 'sms'], defaultValue: 'app' },
          { key: 'status', label: 'Statut', type: 'select', options: ['publiee', 'brouillon'], defaultValue: 'publiee' },
          { key: 'body', label: 'Message', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'title', label: 'Annonce' },
          { key: 'audience', label: 'Destinataires', format: 'badge' },
          { key: 'channel', label: 'Canal', format: 'badge' },
          { key: 'created_at', label: 'Publiée le', format: 'date' },
        ],
        badgeMap: {
          tous: { label: 'Tous', className: 'bg-primary-100 text-primary-800' },
          membres: { label: 'Membres', className: 'bg-accent-100 text-accent-900' },
          bureau: { label: 'Bureau', className: 'bg-secondary-100 text-secondary-900' },
          partenaires: { label: 'Partenaires', className: 'bg-background-200/70 text-foreground-700' },
          public: { label: 'Public', className: 'bg-background-200/70 text-foreground-700' },
          app: { label: 'Application', className: 'bg-secondary-100 text-secondary-900' },
          email: { label: 'E-mail', className: 'bg-primary-100 text-primary-800' },
          sms: { label: 'SMS', className: 'bg-accent-100 text-accent-900' },
          publiee: { label: 'Publiée', className: 'bg-accent-500 text-background-50' },
          brouillon: { label: 'Brouillon', className: 'bg-background-200/70 text-foreground-700' },
        },
        emptyHint: 'Rédigez votre première annonce officielle.',
        searchKeys: ['title', 'body'],
      },
    ],
  },
  {
    key: 'archives',
    label: 'Gestion des archives',
    short: 'Archives',
    icon: 'ri-archive-2-line',
    title: 'Gestion des archives',
    description: 'Classement par secteur, thème, date et organe, avec niveau d’accès.',
    modules: [
      {
        table: 'assoc_archives',
        title: 'Archives documentaires',
        description: 'Statuts, règlements, PV et pièces justificatives classés et traçables.',
        icon: 'ri-folder-shield-2-line',
        fields: [
          { key: 'title', label: 'Titre du document', required: true, full: true },
          { key: 'category', label: 'Thème / secteur' },
          { key: 'organ', label: 'Organe concerné' },
          { key: 'doc_date', label: 'Date du document', type: 'date' },
          { key: 'access_level', label: 'Niveau d’accès', type: 'select', options: ['public', 'interne', 'restreint'], defaultValue: 'interne' },
          { key: 'file_url', label: 'Fichier / lien', type: 'url', full: true },
          { key: 'notes', label: 'Notes', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'title', label: 'Document' },
          { key: 'category', label: 'Thème' },
          { key: 'organ', label: 'Organe' },
          { key: 'doc_date', label: 'Date', format: 'date' },
          { key: 'access_level', label: 'Accès', format: 'badge' },
          { key: 'file_url', label: 'Fichier', format: 'link' },
        ],
        badgeMap: {
          public: { label: 'Public', className: 'bg-accent-100 text-accent-900' },
          interne: { label: 'Interne', className: 'bg-secondary-100 text-secondary-900' },
          restreint: { label: 'Restreint', className: 'bg-red-100 text-red-700' },
        },
        emptyHint: 'Archivez vos statuts, règlements et procès-verbaux.',
        searchKeys: ['title', 'category', 'organ', 'notes'],
      },
    ],
  },
  {
    key: 'projets',
    label: 'Projets & activités',
    short: 'Projets',
    icon: 'ri-calendar-2-line',
    title: 'Projets & activités',
    description: 'Planification, calendrier, suivi et indicateurs de performance.',
    modules: [
      {
        table: 'assoc_projects',
        title: 'Projets & activités',
        description: 'Suivez l’avancement, le budget et les KPI de chaque activité.',
        icon: 'ri-projector-line',
        fields: [
          { key: 'title', label: 'Projet / activité', required: true, full: true },
          { key: 'status', label: 'Statut', type: 'select', options: ['planifie', 'en_cours', 'termine', 'suspendu'], defaultValue: 'planifie' },
          { key: 'start_date', label: 'Début', type: 'date' },
          { key: 'end_date', label: 'Fin', type: 'date' },
          { key: 'budget', label: 'Budget', type: 'number' },
          { key: 'progress', label: 'Avancement (%)', type: 'number' },
          { key: 'kpi', label: 'Indicateurs (KPI)', full: true, placeholder: 'Ex : 200 bénéficiaires, 3 villages' },
          { key: 'description', label: 'Description', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'title', label: 'Projet' },
          { key: 'status', label: 'Statut', format: 'badge' },
          { key: 'start_date', label: 'Début', format: 'date' },
          { key: 'end_date', label: 'Fin', format: 'date' },
          { key: 'progress', label: 'Avancement', format: 'percent' },
          { key: 'budget', label: 'Budget', format: 'money' },
        ],
        badgeMap: {
          planifie: { label: 'Planifié', className: 'bg-secondary-100 text-secondary-900' },
          en_cours: { label: 'En cours', className: 'bg-primary-100 text-primary-800' },
          termine: { label: 'Terminé', className: 'bg-accent-500 text-background-50' },
          suspendu: { label: 'Suspendu', className: 'bg-red-100 text-red-700' },
        },
        emptyHint: 'Planifiez votre première activité ou votre premier projet.',
        searchKeys: ['title', 'description', 'kpi'],
      },
    ],
  },
  {
    key: 'conformite',
    label: 'Conformité & transparence',
    short: 'Conformité',
    icon: 'ri-shield-check-line',
    title: 'Conformité & transparence',
    description: 'Historique des décisions, plaintes et recours internes.',
    modules: [
      {
        table: 'assoc_complaints',
        title: 'Plaintes & recours',
        description: 'Chaque réclamation est suivie jusqu’à sa clôture.',
        icon: 'ri-feedback-line',
        fields: [
          { key: 'subject', label: 'Objet', required: true, full: true },
          { key: 'status', label: 'Statut', type: 'select', options: ['ouverte', 'en_cours', 'cloturee'], defaultValue: 'ouverte' },
          { key: 'body', label: 'Description', type: 'textarea', full: true },
          { key: 'response', label: 'Réponse / décision', type: 'textarea', full: true },
        ],
        columns: [
          { key: 'subject', label: 'Objet' },
          { key: 'status', label: 'Statut', format: 'badge' },
          { key: 'created_at', label: 'Déposée le', format: 'date' },
        ],
        badgeMap: {
          ouverte: { label: 'Ouverte', className: 'bg-secondary-100 text-secondary-900' },
          en_cours: { label: 'En cours', className: 'bg-primary-100 text-primary-800' },
          cloturee: { label: 'Clôturée', className: 'bg-accent-500 text-background-50' },
        },
        emptyHint: 'Aucune plainte enregistrée.',
        searchKeys: ['subject', 'body', 'response'],
      },
      {
        table: 'assoc_audit_log',
        title: 'Journal des actions',
        description: 'Historique horodaté des décisions et modifications.',
        icon: 'ri-history-line',
        fields: [
          { key: 'action', label: 'Action réalisée', required: true, full: true },
          { key: 'actor', label: 'Auteur' },
          { key: 'target', label: 'Objet concerné' },
        ],
        columns: [
          { key: 'action', label: 'Action' },
          { key: 'actor', label: 'Auteur' },
          { key: 'target', label: 'Objet' },
          { key: 'created_at', label: 'Date', format: 'datetime' },
        ],
        emptyHint: 'Le journal se remplit au fil des décisions consignées.',
        searchKeys: ['action', 'actor', 'target'],
      },
    ],
  },
  {
    key: 'acces',
    label: 'Accès & sécurité',
    short: 'Accès',
    icon: 'ri-lock-2-line',
    title: 'Accès & sécurité',
    description: 'Comptes, rôles, sauvegardes et protection des données.',
    security: true,
    modules: [
      {
        table: 'assoc_members',
        title: 'Rôles & autorisations des membres',
        description: 'Le rôle de chaque membre détermine son niveau d’accès.',
        icon: 'ri-shield-user-line',
        fields: [
          { key: 'full_name', label: 'Nom complet / organisation', required: true, full: true },
          { key: 'role', label: 'Rôle / fonction' },
          { key: 'status', label: 'Statut', type: 'select', options: ['actif', 'en_attente', 'suspendu', 'expire'], defaultValue: 'actif' },
        ],
        columns: [
          { key: 'full_name', label: 'Membre' },
          { key: 'role', label: 'Rôle' },
          { key: 'status', label: 'Statut', format: 'badge' },
        ],
        badgeMap: MEMBER_STATUS,
        emptyHint: 'Ajoutez les membres pour leur attribuer un rôle.',
        searchKeys: ['full_name', 'role'],
      },
    ],
  },
];

export function getAssocSection(key: string | undefined): AssocSection {
  return (
    ASSOC_SECTIONS.find((s) => s.key === key) ||
    ASSOC_SECTIONS.find((s) => s.key === 'gouvernance') ||
    ASSOC_SECTIONS[0]
  );
}

// ─────────────────────────────────────────────────────────────
// Navigation de l'espace association.
// Même logique que le dashboard commerçant : quelques entrées principales,
// puis des groupes dépliables (site, entreprise, réglages, outils, mes apps).
// Les pages partagées (finance, gestionpro, médias, paramètres…) ouvrent
// les pages correspondantes du dashboard, qui acceptent les comptes association.
// ─────────────────────────────────────────────────────────────

export interface AssocNavItem {
  key: string;
  label: string;
  icon: string;
  to: string;
}

export interface AssocNavGroup {
  key: string;
  label: string;
  icon: string;
  items: AssocNavItem[];
}

/** Entrées toujours visibles, en haut du menu. */
export const ASSOC_PRIMARY_NAV: AssocNavItem[] = [
  { key: 'gouvernance', label: 'Gouvernance', icon: 'ri-government-line', to: '/association' },
  { key: 'organigramme', label: 'Organigramme', icon: 'ri-organization-chart', to: '/association/organigramme' },
  { key: 'mandats', label: 'Mandats', icon: 'ri-calendar-todo-line', to: '/association/mandats' },
  { key: 'affiliation', label: 'Affiliation', icon: 'ri-links-line', to: '/association/affiliation' },
  { key: 'membres', label: 'Membres', icon: 'ri-team-line', to: '/association/membres' },
  { key: 'finance', label: 'Cotisations', icon: 'ri-wallet-3-line', to: '/association/finance' },
  { key: 'administration', label: 'Administration', icon: 'ri-survey-line', to: '/association/administration' },
];

/** Groupes dépliables du menu. */
export const ASSOC_NAV_GROUPS: AssocNavGroup[] = [
  {
    key: 'communication',
    label: 'Communication',
    icon: 'ri-megaphone-line',
    items: [
      { key: 'annonces', label: 'Annonces & circulaires', icon: 'ri-notification-3-line', to: '/association/communication' },
      { key: 'clients', label: 'Clients & communication', icon: 'ri-contacts-book-2-line', to: '/association/customers' },
      { key: 'messages', label: 'Messages', icon: 'ri-chat-3-line', to: '/association/messages' },
      { key: 'besoins', label: 'Besoins', icon: 'ri-hand-heart-line', to: '/association/besoins' },
      { key: 'evenements', label: 'Événements', icon: 'ri-calendar-event-line', to: '/association/events' },
    ],
  },
  {
    key: 'conformite',
    label: 'Archives & conformité',
    icon: 'ri-shield-check-line',
    items: [
      { key: 'archives', label: 'Archives', icon: 'ri-archive-2-line', to: '/association/archives' },
      { key: 'conformite', label: 'Conformité', icon: 'ri-shield-check-line', to: '/association/conformite' },
      { key: 'acces', label: 'Accès', icon: 'ri-lock-2-line', to: '/association/acces' },
    ],
  },
  {
    key: 'site',
    label: 'Mon site internet',
    icon: 'ri-global-line',
    items: [
      { key: 'siteweb', label: 'Mon siteweb', icon: 'ri-global-line', to: '/association/mon-siteweb' },
      { key: 'blog', label: 'Blog', icon: 'ri-article-line', to: '/association/blog' },
      { key: 'temoignage', label: 'Mon témoignage', icon: 'ri-chat-quote-line', to: '/association/temoignages' },
      { key: 'mylinks', label: 'Statistiques MyLinks', icon: 'ri-bar-chart-box-line', to: '/association/mylinks-stats' },
      { key: 'themestore', label: 'ThemeStore', icon: 'ri-palette-line', to: '/association/themestore' },
    ],
  },
  {
    key: 'entreprise',
    label: 'Mon entreprise',
    icon: 'ri-building-4-line',
    items: [
      { key: 'entreprise', label: 'Mon entreprise', icon: 'ri-organization-chart', to: '/association/core' },
      { key: 'utilisateurs', label: "Gestion d'utilisateurs", icon: 'ri-user-settings-line', to: '/association/users' },
      { key: 'journal', label: "Journal d'activité", icon: 'ri-history-line', to: '/association/journal' },
    ],
  },
  {
    key: 'reglages',
    label: 'Contenus & réglages',
    icon: 'ri-settings-3-line',
    items: [
      { key: 'medias', label: 'Médias', icon: 'ri-image-line', to: '/association/media' },
      { key: 'documents', label: 'Documents', icon: 'ri-file-text-line', to: '/association/documents' },
      { key: 'stockage', label: 'Stockage', icon: 'ri-database-2-line', to: '/association/storage' },
      { key: 'parametres', label: 'Paramètres', icon: 'ri-settings-3-line', to: '/association/settings' },
    ],
  },
  {
    key: 'croissance',
    label: 'Croissance & outils',
    icon: 'ri-line-chart-line',
    items: [
      { key: 'statistiques', label: 'Statistiques', icon: 'ri-line-chart-line', to: '/association/analytics' },
      { key: 'sportteam', label: 'SPORT TEAM', icon: 'ri-basketball-line', to: '/association/sportteam' },
      { key: 'gksimulator', label: 'GK Simulator', icon: 'ri-line-chart-line', to: '/association/gksimulator' },
      { key: 'appstore', label: 'AppStore', icon: 'ri-apps-2-line', to: '/association/appstore' },
      { key: 'mes-apps', label: 'Mes Apps', icon: 'ri-toggle-line', to: '/association/apps' },
    ],
  },
];

/** Toutes les entrées connues (pour le libellé de l'en-tête). */
export function findAssocNavLabel(pathname: string): { title: string; description: string } | null {
  const primary = ASSOC_PRIMARY_NAV.find((item) => item.to === pathname);
  if (primary) {
    if (primary.key === 'finance') {
      return {
        title: primary.label,
        description: 'Cotisations mensuelles des membres, encaissements et retards de paiement.',
      };
    }
    if (primary.key === 'mandats') {
      return {
        title: 'Mandats',
        description: 'Mandat en cours, clôture et consultation des mandats passés.',
      };
    }
    const section = ASSOC_SECTIONS.find((s) => s.key === primary.key);
    return { title: primary.label, description: section?.description || '' };
  }
  for (const group of ASSOC_NAV_GROUPS) {
    const item = group.items.find((i) => i.to === pathname);
    if (item) return { title: item.label, description: group.label };
  }
  return null;
}