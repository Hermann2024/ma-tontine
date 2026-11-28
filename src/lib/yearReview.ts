import {
  FOND_AIDE_CIBLE,
  type AidEvent,
  type Loan,
  type Member,
  type MonthSession,
} from '../types'
import { aidToReplenish, ensureAidBalances } from './aidFund'
import { beneficiaryAmount, isSessionBeneficiary } from './beneficiaries'
import {
  computeYearEndSettlement,
  interestRemainingOnPeriod,
  loanRulesFromSettings,
  outstandingLoans,
  round2,
} from './finance'
import { cotisationsThroughMonth } from './potSchedule'

export interface MemberYearReview {
  memberId: string
  cotisation: number
  repas: number
  projet: number
  fondDeCaisse: number
  epargne: number
  emprunt: number
  remboursement: number
  remboursementInteret: number
  potsRecus: number
  potsCount: number
  epargneInterets: number
  totalEpargnePlusInterets: number
  empruntsActifs: number
  capitalRestantEmprunts: number
  interetsEmpruntsPayes: number
  /** Intérêts d'emprunt encore dus (non versés) */
  interetsEmpruntsDus: number
  echeancierRestant: number
  /** Mois restants d'échéancier (max sur les pots ouverts) */
  moisRestantsEcheancier: number
  /** À ramener en décembre : cotisation restante (échéancier) */
  aRamenerCotisation: number
  /** À ramener : capital d'emprunts restant */
  aRamenerCapitalEmprunt: number
  /** À ramener : intérêts d'emprunts dus */
  aRamenerInteretsEmprunt: number
  /** Total à ramener = cotisation restante + capital + intérêts */
  aRamenerTotal: number
  fondAideSolde: number
  fondAideARecompleter: number
  deuilsRecus: number
  deuilsRecusCount: number
  deuilsContribues: number
  naissancesRecues: number
  naissancesRecuesCount: number
  naissancesContribuees: number
}

/** Dernier mois de séance de l'année (pour calculer le reste jusqu'à décembre). */
export function latestSessionMonth(
  sessions: MonthSession[],
  year: number,
): number {
  let max = 1
  for (const s of sessions) {
    if (s.year === year && s.month > max) max = s.month
  }
  return max
}

export function computeMemberYearReviews(
  year: number,
  members: Member[],
  sessions: MonthSession[],
  loans: Loan[],
  aidFundBalances: Record<string, number>,
  aidEvents: AidEvent[],
  asOfMonth = latestSessionMonth(sessions, year),
): MemberYearReview[] {
  const balances = ensureAidBalances(aidFundBalances, members)
  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    undefined,
    loanRulesFromSettings(),
  )
  const interestByMember = new Map(
    settlement.lines.map((l) => [l.memberId, l.interetEngendre]),
  )
  const yearSessions = sessions.filter((s) => s.year === year)
  const yearEvents = aidEvents.filter((e) => e.year === year)

  return members.map((m) => {
    let cotisation = 0
    let repas = 0
    let projet = 0
    let fondDeCaisse = 0
    let epargne = 0
    let emprunt = 0
    let remboursement = 0
    let remboursementInteret = 0
    let potsRecus = 0
    let potsCount = 0

    for (const session of yearSessions) {
      const entry = session.entries.find((e) => e.memberId === m.id)
      if (entry) {
        cotisation += entry.cotisation || 0
        repas += entry.repas || 0
        projet += entry.projet || 0
        fondDeCaisse += entry.fondDeCaisse || 0
        epargne += entry.epargne || 0
        emprunt += entry.emprunt || 0
        remboursement += entry.remboursement || 0
        remboursementInteret += entry.remboursementInteret || 0
      }
      if (isSessionBeneficiary(session, m.id)) {
        potsCount += 1
        potsRecus += beneficiaryAmount(session, m.id)
      }
    }

    const memberLoans = loans.filter(
      (l) =>
        l.memberId === m.id &&
        (l.borrowDate.startsWith(String(year)) ||
          l.payments.some((p) => p.date.startsWith(String(year)))),
    )
    const actifs = outstandingLoans(memberLoans)
    const capitalRestantEmprunts = round2(
      actifs.reduce((s, l) => s + l.remainingPrincipal, 0),
    )
    const interetsEmpruntsDus = round2(
      actifs.reduce((s, l) => s + interestRemainingOnPeriod(l), 0),
    )
    const interetsEmpruntsPayes = round2(
      memberLoans.reduce((s, l) => {
        return (
          s +
          l.payments
            .filter((p) => p.date.startsWith(String(year)))
            .reduce((ps, p) => ps + p.interestPaid, 0)
        )
      }, 0),
    )

    const potsRecusRound = round2(potsRecus)
    const cotisationsJanToAsOf = cotisationsThroughMonth(
      sessions,
      year,
      asOfMonth,
      m.id,
    )
    // Reste échéancier = pots reçus − cotisations déjà versées (jan → mois courant)
    const echeancierRestant = round2(
      Math.max(0, potsRecusRound - cotisationsJanToAsOf),
    )
    const moisRestantsEcheancier =
      echeancierRestant > 0.009 ? Math.max(0, 12 - asOfMonth) : 0

    const aRamenerCotisation = echeancierRestant
    const aRamenerCapitalEmprunt = capitalRestantEmprunts
    const aRamenerInteretsEmprunt = interetsEmpruntsDus
    const aRamenerTotal = round2(
      aRamenerCotisation + aRamenerCapitalEmprunt + aRamenerInteretsEmprunt,
    )

    const fondAideSolde = round2(balances[m.id] ?? FOND_AIDE_CIBLE)
    const deuilEvents = yearEvents.filter((e) => e.kind === 'deuil')
    const naissanceEvents = yearEvents.filter((e) => e.kind === 'naissance')

    const deuilsRecusEvents = deuilEvents.filter((e) => e.beneficiaryId === m.id)
    const deuilsRecus = round2(
      deuilsRecusEvents.reduce((s, e) => s + e.totalReceived, 0),
    )
    const deuilsContribues = round2(
      deuilEvents
        .filter((e) => e.contributorIds.includes(m.id))
        .reduce((s, e) => s + e.amountPerMember, 0),
    )

    const naissancesRecuesEvents = naissanceEvents.filter(
      (e) => e.beneficiaryId === m.id,
    )
    const naissancesRecues = round2(
      naissancesRecuesEvents.reduce((s, e) => s + e.totalReceived, 0),
    )
    const naissancesContribuees = round2(
      naissanceEvents
        .filter((e) => e.contributorIds.includes(m.id))
        .reduce((s, e) => s + e.amountPerMember, 0),
    )

    const epargneInterets = interestByMember.get(m.id) ?? 0
    const epargneRound = round2(epargne)

    return {
      memberId: m.id,
      cotisation: round2(cotisation),
      repas: round2(repas),
      projet: round2(projet),
      fondDeCaisse: round2(fondDeCaisse),
      epargne: epargneRound,
      emprunt: round2(emprunt),
      remboursement: round2(remboursement),
      remboursementInteret: round2(remboursementInteret),
      potsRecus: round2(potsRecus),
      potsCount,
      epargneInterets: round2(epargneInterets),
      totalEpargnePlusInterets: round2(epargneRound + epargneInterets),
      empruntsActifs: actifs.length,
      capitalRestantEmprunts,
      interetsEmpruntsPayes,
      interetsEmpruntsDus,
      echeancierRestant,
      moisRestantsEcheancier,
      aRamenerCotisation,
      aRamenerCapitalEmprunt,
      aRamenerInteretsEmprunt,
      aRamenerTotal,
      fondAideSolde,
      fondAideARecompleter: aidToReplenish(fondAideSolde),
      deuilsRecus,
      deuilsRecusCount: deuilsRecusEvents.length,
      deuilsContribues,
      naissancesRecues,
      naissancesRecuesCount: naissancesRecuesEvents.length,
      naissancesContribuees,
    }
  })
}
