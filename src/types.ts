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
  /** Montant emprunté lors de cette réunion */
  emprunt: number
  /** Paiement (partiel ou total) versé à cette réunion */
  remboursement: number
}

export interface YearEndLine {
  memberId: string
  epargneVersee: number
  interetEngendre: number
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

export interface MonthSession {
  id: string
  year: number
  month: number
  day: number
  beneficiaryId: string | null
  entries: MemberEntry[]
  compteRendu: string
}

export type LoanStatus = 'actif' | 'rembourse'

export interface LoanPayment {
  id: string
  sessionId: string
  date: string
  amount: number
  principalPaid: number
  interestPaid: number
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
