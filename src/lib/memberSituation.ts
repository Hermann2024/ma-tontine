import {
  FOND_AIDE_CIBLE,
  MONTHS_FR,
  type AidEvent,
  type Loan,
  type Member,
  type MonthSession,
} from '../types'
import { aidToReplenish, ensureAidBalances } from './aidFund'
import {
  beneficiaryAmount,
  computePotShareSummary,
  isSessionBeneficiary,
} from './beneficiaries'
import {
  computeYearEndSettlement,
  interestRemainingOnPeriod,
  loanRulesFromSettings,
  normalizeLoan,
  outstandingLoans,
  round2,
  sessionTotals,
} from './finance'
import { computeYearPotSchedules } from './potSchedule'
import {
  computeRetourEnCaisseBalance,
  potTotalWithRetour,
} from './retourEnCaisse'

export interface MemberMonthSituation {
  memberId: string
  cotisation: number
  cotisationSuggeree: number
  repas: number
  projet: number
  epargne: number
  fondDeCaisse: number
  emprunt: number
  remboursement: number
  remboursementInteret: number
  potRecu: number
  isPostulant: boolean
  echeancierRestant: number
  mensualiteAjustee: number
  capitalEmpruntDu: number
  interetsEmpruntDus: number
  fondAideSolde: number
  fondAideARecompleter: number
}

export interface YearReadinessIssue {
  id: string
  level: 'warn' | 'danger' | 'info'
  title: string
  detail: string
}

export interface YearReadinessReport {
  year: number
  asOfMonth: number
  sessionsCount: number
  closedCount: number
  openSessions: { label: string; id: string }[]
  retourEnCaisseSolde: number
  totalEpargne: number
  totalInteretsPrevus: number
  totalEcheanciersRestants: number
  totalCapitalEmprunts: number
  totalInteretsEmpruntsDus: number
  overAllocatedSessions: { label: string; deficit: number }[]
  issues: YearReadinessIssue[]
  members: MemberMonthSituation[]
}

function sessionLabel(s: MonthSession): string {
  return `${s.day} ${MONTHS_FR[s.month - 1]} ${s.year}`
}

/** Situation de chaque membre pour la séance courante (+ vision année). */
export function computeMemberMonthSituations(
  session: MonthSession,
  sessions: MonthSession[],
  members: Member[],
  loans: Loan[],
  aidFundBalances: Record<string, number>,
): MemberMonthSituation[] {
  const balances = ensureAidBalances(aidFundBalances, members)
  // Situation année = jan → dernier mois saisi (ex. novembre), pas la seule séance ouverte
  const asOfMonth = sessions
    .filter((s) => s.year === session.year)
    .reduce((max, s) => Math.max(max, s.month), session.month)
  const schedules = computeYearPotSchedules(
    sessions,
    members,
    session.year,
    asOfMonth,
  )

  return members.map((m) => {
    const entry = session.entries.find((e) => e.memberId === m.id)
    const memberSchedules = schedules.filter((s) => s.memberId === m.id)
    const actifs = outstandingLoans(
      loans.filter((l) => l.memberId === m.id),
    ).map(normalizeLoan)

    return {
      memberId: m.id,
      cotisation: round2(entry?.cotisation || 0),
      cotisationSuggeree: round2(
        memberSchedules
          .filter((s) => s.status === 'en_cours')
          .reduce((sum, s) => sum + s.nextInstallment, 0),
      ),
      repas: round2(entry?.repas || 0),
      projet: round2(entry?.projet || 0),
      epargne: round2(entry?.epargne || 0),
      fondDeCaisse: round2(entry?.fondDeCaisse || 0),
      emprunt: round2(entry?.emprunt || 0),
      remboursement: round2(entry?.remboursement || 0),
      remboursementInteret: round2(entry?.remboursementInteret || 0),
      potRecu: isSessionBeneficiary(session, m.id)
        ? round2(beneficiaryAmount(session, m.id))
        : 0,
      isPostulant: isSessionBeneficiary(session, m.id),
      echeancierRestant: round2(
        memberSchedules.reduce((sum, s) => sum + s.remainingToPay, 0),
      ),
      mensualiteAjustee: round2(
        memberSchedules
          .filter((s) => s.status === 'en_cours')
          .reduce((sum, s) => sum + s.nextInstallment, 0),
      ),
      capitalEmpruntDu: round2(
        actifs.reduce((sum, l) => sum + l.remainingPrincipal, 0),
      ),
      interetsEmpruntDus: round2(
        actifs.reduce((sum, l) => sum + interestRemainingOnPeriod(l), 0),
      ),
      fondAideSolde: round2(balances[m.id] ?? FOND_AIDE_CIBLE),
      fondAideARecompleter: aidToReplenish(balances[m.id] ?? FOND_AIDE_CIBLE),
    }
  })
}

/** Bilan de préparation avant décembre (pas de surprise). */
export function computeYearReadiness(
  year: number,
  asOfMonth: number,
  members: Member[],
  sessions: MonthSession[],
  loans: Loan[],
  aidFundBalances: Record<string, number>,
  aidEvents: AidEvent[],
): YearReadinessReport {
  const yearSessions = sessions.filter((s) => s.year === year)
  const openSessions = yearSessions
    .filter((s) => !s.closed)
    .map((s) => ({ id: s.id, label: sessionLabel(s) }))

  const overAllocatedSessions: { label: string; deficit: number }[] = []
  for (const s of yearSessions) {
    const share = computePotShareSummary(s, potTotalWithRetour(s))
    if (share.overAllocated) {
      overAllocatedSessions.push({
        label: sessionLabel(s),
        deficit: round2(Math.abs(share.remaining)),
      })
    }
  }

  const schedules = computeYearPotSchedules(
    sessions,
    members,
    year,
    asOfMonth,
  )
  const totalEcheanciersRestants = round2(
    schedules.reduce((sum, s) => sum + s.remainingToPay, 0),
  )

  const actifs = outstandingLoans(loans).map(normalizeLoan)
  const totalCapitalEmprunts = round2(
    actifs.reduce((sum, l) => sum + l.remainingPrincipal, 0),
  )
  const totalInteretsEmpruntsDus = round2(
    actifs.reduce((sum, l) => sum + interestRemainingOnPeriod(l), 0),
  )

  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    undefined,
    loanRulesFromSettings(),
  )

  const current =
    yearSessions.find((s) => s.month === asOfMonth) ||
    yearSessions[yearSessions.length - 1]
  const membersSituation = current
    ? computeMemberMonthSituations(
        current,
        sessions,
        members,
        loans,
        aidFundBalances,
      )
    : []

  const issues: YearReadinessIssue[] = []

  if (openSessions.length > 0) {
    issues.push({
      id: 'open-sessions',
      level: 'warn',
      title: 'Séances encore ouvertes',
      detail: openSessions.map((s) => s.label).join(' · '),
    })
  }

  for (const o of overAllocatedSessions) {
    issues.push({
      id: `over-${o.label}`,
      level: 'danger',
      title: `Cotisation trop attribuée — ${o.label}`,
      detail: `Déficit ${o.deficit.toFixed(2)} € — couvrir avec le retour en caisse ou réduire les souhaits`,
    })
  }

  if (totalEcheanciersRestants > 0.009) {
    issues.push({
      id: 'schedules',
      level: 'info',
      title: 'Échéanciers restants',
      detail: `${totalEcheanciersRestants.toFixed(2)} € encore dus par les postulants d'ici fin d'année`,
    })
  }

  if (totalCapitalEmprunts > 0.009 || totalInteretsEmpruntsDus > 0.009) {
    issues.push({
      id: 'loans',
      level: 'warn',
      title: 'Emprunts actifs',
      detail: `Capital ${totalCapitalEmprunts.toFixed(2)} € · intérêts période ${totalInteretsEmpruntsDus.toFixed(2)} €`,
    })
  }

  const retour = computeRetourEnCaisseBalance(sessions)
  if (retour > 0.009) {
    issues.push({
      id: 'retour',
      level: 'info',
      title: 'Retour en caisse disponible',
      detail: `${retour.toFixed(2)} € utilisables pour les séances à venir`,
    })
  }

  const emptyOpen = yearSessions.filter(
    (s) =>
      !s.closed &&
      sessionTotals(s).cotisation <= 0 &&
      normalizeBenefCount(s) === 0,
  )
  if (emptyOpen.length > 0) {
    issues.push({
      id: 'empty-open',
      level: 'warn',
      title: 'Séances vides ouvertes',
      detail: emptyOpen.map(sessionLabel).join(' · '),
    })
  }

  void aidEvents

  return {
    year,
    asOfMonth,
    sessionsCount: yearSessions.length,
    closedCount: yearSessions.filter((s) => s.closed).length,
    openSessions,
    retourEnCaisseSolde: retour,
    totalEpargne: settlement.totalEpargne,
    totalInteretsPrevus: settlement.totalInterets,
    totalEcheanciersRestants,
    totalCapitalEmprunts,
    totalInteretsEmpruntsDus,
    overAllocatedSessions,
    issues,
    members: membersSituation,
  }
}

function normalizeBenefCount(session: MonthSession): number {
  return (session.beneficiaries || []).length
}
