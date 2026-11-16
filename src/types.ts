export const MEMBER_POSTES = [
  'Président',
  'Vice-président',
  'Trésorier',
  'Commissaire au compte',
  'Censeur',
  'Membre',
] as const

export type MemberPoste = (typeof MEMBER_POSTES)[number]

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
  /** Part des intérêts d'emprunts (5 % / 2 mois) au prorata de l'épargne */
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

/** Nombre max de postulants au pot par réunion */
export const MAX_POT_BENEFICIARIES = 6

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
  borrowDate: string
  dueDate: string
  status: LoanStatus
  payments: LoanPayment[]
  repaidAt?: string
  /**
   * Intérêts cumulés générés : 5 % du capital restant à chaque période
   * de 2 mois depuis la date d'emprunt (tant que le capital n'est pas soldé).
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

/** Occasions ponctuelles (hors tableau mensuel) */
export type AidEventKind = 'deuil' | 'naissance'

/** Deuil (fond d'aide) ou naissance (don cash 10 € / membre) */
export interface AidEvent {
  id: string
  kind: AidEventKind
  date: string
  year: number
  beneficiaryId: string
  /** Motif deuil, ou note naissance (ex. prénom) */
  reason: string
  amountPerMember: number
  /** Total reçu par le bénéficiaire */
  totalReceived: number
  contributorIds: string[]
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
}

export const INTEREST_RATE = 0.05
export const LOAN_DURATION_MONTHS = 2
/** Fond d'aide nominal par membre */
export const FOND_AIDE_CIBLE = 200
/** Prélèvement deuil sur chaque membre (hors bénéficiaire) */
export const FOND_AIDE_DEUIL = 70
/** Don naissance par chaque autre membre */
export const NAISSANCE_DON = 10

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
