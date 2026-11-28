/** Postes proposés par défaut (personnalisables dans Paramètres) */
export const MEMBER_POSTES = [
  'Président',
  'Vice-président',
  'Trésorier',
  'Commissaire au compte',
  'Censeur',
  'Membre',
] as const

/** Libellé de poste libre (catalogue réglable par association) */
export type MemberPoste = string

export interface Member {
  id: string
  nom: string
  prenom: string
  poste: MemberPoste
  adresse: string
  nomPere: string
  nomMere: string
  enfants: string
  mari: string
  telephone: string
  /**
   * Code d'accès au compte / fiche du membre (4–12 car.).
   * Le code bureau reste le maître et ouvre tous les comptes.
   */
  accessCode: string
  createdAt: string
}

export interface MemberEntry {
  memberId: string
  cotisation: number
  repas: number
  projet: number
  fondDeCaisse: number
  /** Épargne personnelle (base des intérêts de fin d'année) */
  epargne: number
  /** Montant emprunté lors de cette réunion */
  emprunt: number
  /** Remboursement du capital (sans intérêts) */
  remboursement: number
  /** Paiement des intérêts (5 % / période de 2 mois) */
  remboursementInteret: number
}

export interface YearEndLine {
  memberId: string
  /** Somme des épargnes sur l'année */
  epargneVersee: number
  /**
   * Intérêts gagnés : 5 % / 2 mois uniquement sur la part d'épargne
   * effectivement prêtée (matching dépôt → emprunt dans le temps).
   */
  interetEngendre: number
  /** Épargne + intérêts — versé au membre en fin d'année */
  total: number
}

export interface YearEndSettlement {
  year: number
  verse: boolean
  verseAt?: string
  lines: YearEndLine[]
  totalEpargne: number
  totalInterets: number
  totalGeneral: number
}

/** Part du pot prise par un membre (jusqu'à 3 le même mois) */
export interface PotBeneficiary {
  memberId: string
  /** Montant du pot reçu par ce membre */
  amount: number
}

/** Bureau de la séance (peut changer à chaque réunion) */
export interface SessionBureau {
  presidentId: string | null
  tresorierId: string | null
  censeurId: string | null
  commissaireId: string | null
}

export const emptySessionBureau = (): SessionBureau => ({
  presidentId: null,
  tresorierId: null,
  censeurId: null,
  commissaireId: null,
})

export interface MonthSession {
  id: string
  year: number
  month: number
  day: number
  /** @deprecated migré vers beneficiaries */
  beneficiaryId?: string | null
  /** 1 à 3 bénéficiaires du pot ce mois-ci */
  beneficiaries: PotBeneficiary[]
  /** Rôles du jour pour cette réunion */
  bureau: SessionBureau
  entries: MemberEntry[]
  compteRendu: string
  /** Séance figée après validation */
  closed: boolean
  closedAt?: string
  /** Ex. Président du jour */
  closedByRole?: string
  /**
   * Montant du pot non pris, crédité au solde « retour en caisse »
   * au moment de la clôture (sert les mois suivants).
   */
  retourEnCaisseCredited?: number
  /**
   * Prélèvement sur le solde retour en caisse pour alimenter le pot
   * de cette séance.
   */
  retourEnCaisseUsed?: number
}

/** Nombre max de postulants à la cotisation par réunion (défaut) */
export const MAX_COTISATION_BENEFICIARIES = 6
/** @deprecated alias — préférer MAX_COTISATION_BENEFICIARIES */
export const MAX_POT_BENEFICIARIES = MAX_COTISATION_BENEFICIARIES

export type LoanStatus = 'actif' | 'rembourse'

export type LoanPaymentKind = 'principal' | 'interest' | 'mixed'

export interface LoanPayment {
  id: string
  sessionId: string
  date: string
  amount: number
  principalPaid: number
  interestPaid: number
  /** principal = capital ; interest = intérêts période ; mixed = ancien format */
  kind?: LoanPaymentKind
  /** true si ce paiement d'intérêts a prolongé le prêt de 2 mois */
  extended?: boolean
}

export interface Loan {
  id: string
  memberId: string
  /** Réunion où l'emprunt a été saisi */
  sessionId: string
  originalAmount: number
  remainingPrincipal: number
  interestRate: number
  /** Période d'intérêts en mois (figée à la création, défaut settings) */
  periodMonths?: number
  borrowDate: string
  dueDate: string
  status: LoanStatus
  payments: LoanPayment[]
  repaidAt?: string
  /**
   * Intérêts cumulés générés selon le taux et la période de l'emprunt,
   * tant que le capital n'est pas soldé.
   */
  currentPeriodInterest: number
  /** Total des intérêts déjà versés */
  currentPeriodInterestPaid: number
}

export const DEUIL_REASONS = [
  'Père',
  'Mère',
  'Conjoint / compagnon',
  'Enfant',
] as const

export type DeuilReason = (typeof DEUIL_REASONS)[number]

/** Occasions ponctuelles enregistrées (historique) */
export type AidEventKind = 'deuil' | 'naissance' | string

export const AID_EVENT_KIND_LABELS: Record<string, string> = {
  deuil: 'Deuil',
  naissance: 'Naissance',
  mariage: 'Mariage',
  anniversaire: 'Anniversaire',
  voyage: 'Voyage',
  evenement_special: 'Événement spécial',
  deces_parents: 'Décès parents',
  deces_conjoint: 'Décès conjoint',
  deces_grands_parents: 'Décès grands-parents',
}

/** Deuil (fond d'aide) ou naissance / occasion (don cash) */
export interface AidEvent {
  id: string
  kind: AidEventKind
  date: string
  year: number
  beneficiaryId: string
  /** Motif deuil, ou note d'occasion */
  reason: string
  amountPerMember: number
  /** Total reçu par le bénéficiaire */
  totalReceived: number
  contributorIds: string[]
}

/**
 * Type d'événement paramétrable par association
 * (catalogue dans Paramètres — chaque réunion règle les montants à sa guise).
 */
export interface OccasionTypeConfig {
  id: string
  label: string
  /** Montant demandé / membre pour cet événement */
  amountPerMember: number
  enabled: boolean
}

/** Règles métier paramétrables par association (tenant). */
export interface AssociationSettings {
  associationName: string
  currency: string
  /** Nombre de mois / séances dans l'année de tontine (souvent 12) */
  sessionsPerYear: number
  /** Jour de réunion par défaut (1–28) */
  defaultSessionDay: number
  /** Montant repas suggéré à la saisie (0 = libre) */
  defaultRepas: number

  /** Taux d'intérêt par période (ex. 0.05 = 5 %) */
  loanInterestRate: number
  /** Durée d'une période d'intérêts en mois (ex. 2) */
  loanPeriodMonths: number
  /**
   * after_period = 1ʳᵉ échéance à emprunt + N mois
   * from_borrow = intérêts dès le mois d'emprunt
   */
  interestAccruesFrom: 'after_period' | 'from_borrow'
  /** Autoriser le paiement des intérêts sans solder tout le capital */
  allowInterestWithoutPrincipal: boolean
  enableEmprunts: boolean

  enableEpargne: boolean
  enableProjet: boolean
  projetAnnuel: number

  enableFondAide: boolean
  fondAideCible: number
  fondAideDeuil: number
  enableNaissance: boolean
  naissanceDon: number
  /**
   * Catalogue d'événements (mariage, décès, voyage…) :
   * montants et activation propres à chaque association.
   */
  occasionTypes: OccasionTypeConfig[]

  /** Max de postulants à la cotisation collective par séance */
  maxCotisationBeneficiaries: number
  /** Afficher le bouton « partage égal » */
  enableEqualCotisationShare: boolean

  enableRepas: boolean
  enableFondDeCaisse: boolean
  defaultFondDeCaisse: number
  defaultEpargne: number

  /** Postes disponibles pour les fiches membres */
  memberPostes: string[]

  /** 0 = pas de plafond */
  loanMaxAmount: number
  /** Emprunts ouverts max / membre (0 = illimité) */
  loanMaxOpenPerMember: number

  /** Générer automatiquement un rappel « à apporter » chaque mois */
  enableMonthlyReminders: boolean
  /** Jour du mois où le moteur batch envoie les rappels (1 = début de mois) */
  reminderRunOnDay: number

  /**
   * Code d'accès à la vue Bureau (vue d'ensemble).
   * Requis quand un adhérent veut quitter sa vue membre.
   */
  bureauAccessCode: string
}

/** État du moteur batch de rappels mensuels */
export interface ReminderEngineState {
  lastRunAt: string | null
  /** Clé YYYY-MM du dernier envoi */
  lastRunYm: string | null
  lastMemberCount: number
  lastLog: string
}

/** Message interne (rappel mensuel ou note) visible dans l'app / PWA */
export interface InternalMessage {
  id: string
  /** Destinataire (membre de l'association) */
  memberId: string
  kind: 'monthly_reminder' | 'session_report' | 'custom'
  title: string
  body: string
  /** Lignes détaillées « à apporter » */
  lines: { label: string; amount: number }[]
  totalToBring: number
  sessionId: string | null
  year: number
  month: number
  createdAt: string
  readAt?: string | null
}

export interface AppState {
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  yearSettlements: YearEndSettlement[]
  /** Solde actuel du fond d'aide par membre (cible = 200 €) */
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  /**
   * Solde du retour en caisse (reliquats de pot cumulés),
   * disponible pour les mois suivants.
   */
  retourEnCaisseBalance: number
  currentSessionId: string | null
  /** Boîte de messages internes (rappels mensuels, etc.) */
  messages: InternalMessage[]
  /** Journal du moteur batch (début de mois) */
  reminderEngine?: ReminderEngineState
  /**
   * Compteur monotone géré par le serveur.
   * Empêche un onglet / miroir obsolète d'écraser une sauvegarde plus récente.
   */
  revision?: number
  /** Règles de l'association (taux, période, fond d'aide, etc.) */
  settings?: AssociationSettings
}

/** Défauts historiques Amis Solidaires */
export const INTEREST_RATE = 0.05
export const LOAN_DURATION_MONTHS = 2
/** Fond d'aide nominal par membre */
export const FOND_AIDE_CIBLE = 200
/** Prélèvement deuil sur chaque membre (hors bénéficiaire) */
export const FOND_AIDE_DEUIL = 70
/** Don naissance par chaque autre membre */
export const NAISSANCE_DON = 10
/** Cotisation projet annuelle par membre (souvent 5 € / mois) */
export const PROJET_ANNUEL = 60

/** Catalogue d'événements proposé par défaut (modifiable dans Paramètres) */
export const DEFAULT_OCCASION_TYPES: OccasionTypeConfig[] = [
  { id: 'deces_parents', label: 'Décès parents', amountPerMember: 70, enabled: true },
  { id: 'deces_conjoint', label: 'Décès conjoint', amountPerMember: 70, enabled: true },
  {
    id: 'deces_grands_parents',
    label: 'Décès grands-parents',
    amountPerMember: 70,
    enabled: true,
  },
  { id: 'naissance', label: 'Naissance', amountPerMember: 10, enabled: true },
  { id: 'mariage', label: 'Mariage', amountPerMember: 10, enabled: true },
  { id: 'anniversaire', label: 'Anniversaire', amountPerMember: 10, enabled: true },
  { id: 'voyage', label: 'Voyage', amountPerMember: 10, enabled: true },
  {
    id: 'evenement_special',
    label: 'Événement spécial',
    amountPerMember: 10,
    enabled: true,
  },
]

export const DEFAULT_ASSOCIATION_SETTINGS: AssociationSettings = {
  associationName: 'Amis Solidaires',
  currency: 'EUR',
  sessionsPerYear: 12,
  defaultSessionDay: 15,
  defaultRepas: 10,
  loanInterestRate: INTEREST_RATE,
  loanPeriodMonths: LOAN_DURATION_MONTHS,
  interestAccruesFrom: 'from_borrow',
  allowInterestWithoutPrincipal: true,
  enableEmprunts: true,
  enableEpargne: true,
  enableProjet: true,
  projetAnnuel: PROJET_ANNUEL,
  enableFondAide: true,
  fondAideCible: FOND_AIDE_CIBLE,
  fondAideDeuil: FOND_AIDE_DEUIL,
  enableNaissance: true,
  naissanceDon: NAISSANCE_DON,
  occasionTypes: DEFAULT_OCCASION_TYPES,
  maxCotisationBeneficiaries: MAX_COTISATION_BENEFICIARIES,
  enableEqualCotisationShare: true,
  enableRepas: true,
  enableFondDeCaisse: true,
  defaultFondDeCaisse: 0,
  defaultEpargne: 0,
  memberPostes: [...MEMBER_POSTES],
  loanMaxAmount: 0,
  loanMaxOpenPerMember: 0,
  enableMonthlyReminders: true,
  reminderRunOnDay: 1,
  bureauAccessCode: '1234',
}

export const MONTHS_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const
