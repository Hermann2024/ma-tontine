import {
  aidToReplenish,
  ensureAidBalances,
} from './aidFund'
import {
  computePotShareSummary,
  normalizeSessionBeneficiaries,
  potTotalFromCotisations,
} from './beneficiaries'
import {
  interestRemainingOnPeriod,
  normalizeLoan,
  round2,
  sessionTotals,
} from './finance'
import { emptySessionBureau, type AppState, type MonthSession } from '../types'

export type IntegrityLevel = 'ok' | 'warn' | 'error'

export interface IntegrityCheck {
  id: string
  label: string
  level: IntegrityLevel
  detail: string
  blocking: boolean
}

export interface CashPosition {
  fondDeCaisse: number
  retourEnCaisse: number
  capitalDu: number
  interetsPeriodeDus: number
}

export function runIntegrityChecks(
  state: AppState,
  session: MonthSession,
): IntegrityCheck[] {
  const checks: IntegrityCheck[] = []
  const totals = sessionTotals(session)
  const potTotal = potTotalFromCotisations(session)
  const share = computePotShareSummary(session, potTotal)
  const sumCotisations = round2(
    session.entries.reduce((s, e) => s + (e.cotisation || 0), 0),
  )

  // Pot = Σ cotisations
  const potDelta = round2(Math.abs(potTotal - sumCotisations))
  checks.push({
    id: 'pot-equals-cotisations',
    label: 'Pot = somme des cotisations',
    level: potDelta < 0.02 ? 'ok' : 'error',
    detail:
      potDelta < 0.02
        ? `Pot cohérent : ${potTotal.toFixed(2)} €`
        : `Écart ${potDelta.toFixed(2)} € entre pot et cotisations`,
    blocking: true,
  })

  // Σ souhaits ≤ pot
  checks.push({
    id: 'wishes-within-pot',
    label: 'Souhaits ≤ pot',
    level: share.overAllocated ? 'error' : 'ok',
    detail: share.overAllocated
      ? `Dépassement de ${Math.abs(share.remaining).toFixed(2)} €`
      : `Dons ${share.allocated.toFixed(2)} € / pot ${share.potTotal.toFixed(2)} €`,
    blocking: true,
  })

  // Au moins une cotisation
  const hasCotisation = session.entries.some((e) => (e.cotisation || 0) > 0)
  checks.push({
    id: 'has-cotisation',
    label: 'Au moins une cotisation saisie',
    level: hasCotisation ? 'ok' : 'error',
    detail: hasCotisation
      ? `Total cotisations ${totals.cotisation.toFixed(2)} €`
      : 'Aucune cotisation : impossible de clôturer',
    blocking: true,
  })

  // Bureau président + trésorier
  const bureau = session.bureau ?? emptySessionBureau()
  const bureauOk = Boolean(bureau.presidentId && bureau.tresorierId)
  checks.push({
    id: 'bureau-min',
    label: 'Bureau : président et trésorier',
    level: bureauOk ? 'ok' : 'warn',
    detail: bureauOk
      ? 'Président et trésorier désignés'
      : 'Président et/ou trésorier manquant(s)',
    blocking: false,
  })

  // Fond d'aide
  const balances = ensureAidBalances(state.aidFundBalances, state.members)
  const negative = state.members.filter((m) => (balances[m.id] ?? 0) < -0.009)
  const toReplenish = state.members.filter(
    (m) => aidToReplenish(balances[m.id] ?? 0) > 0.009,
  )
  if (negative.length > 0) {
    checks.push({
      id: 'aid-negative',
      label: 'Fond d’aide : soldes ≥ 0',
      level: 'error',
      detail: `${negative.length} membre(s) en solde négatif`,
      blocking: true,
    })
  } else {
    checks.push({
      id: 'aid-replenish',
      label: 'Fond d’aide à recompléter',
      level: toReplenish.length > 0 ? 'warn' : 'ok',
      detail:
        toReplenish.length > 0
          ? `${toReplenish.length} membre(s) doivent recompléter`
          : 'Tous les fonds d’aide sont à jour',
      blocking: false,
    })
  }

  // Cohérence emprunts
  let loanIncoherent = 0
  for (const loan of state.loans) {
    const n = normalizeLoan(loan)
    const paidPrincipal = round2(
      n.payments.reduce((s, p) => s + (p.principalPaid || 0), 0),
    )
    const expectedRemaining = round2(
      Math.max(0, n.originalAmount - paidPrincipal),
    )
    if (Math.abs(expectedRemaining - n.remainingPrincipal) > 0.05) {
      loanIncoherent += 1
    }
  }
  checks.push({
    id: 'loans-coherent',
    label: 'Emprunts : capital cohérent',
    level: loanIncoherent > 0 ? 'error' : 'ok',
    detail:
      loanIncoherent > 0
        ? `${loanIncoherent} emprunt(s) incohérent(s)`
        : 'Tous les emprunts sont cohérents',
    blocking: true,
  })

  // Postulants avec souhait 0 alors que pot > 0 (info)
  const postulants = normalizeSessionBeneficiaries(session)
  const zeroWish =
    potTotal > 0 &&
    postulants.length > 0 &&
    postulants.every((p) => (p.amount || 0) <= 0)
  if (zeroWish) {
    checks.push({
      id: 'postulants-no-wish',
      label: 'Postulants sans souhait saisi',
      level: 'warn',
      detail: 'Des postulants sont cochés mais aucun montant souhaité',
      blocking: false,
    })
  }

  return checks
}

export function canCloseSession(checks: IntegrityCheck[]): boolean {
  return !checks.some((c) => c.blocking && c.level === 'error')
}

export function computeCashPosition(
  state: AppState,
  session: MonthSession,
): CashPosition {
  const totals = sessionTotals(session)
  const share = computePotShareSummary(session)
  const actifs = state.loans.filter((l) => l.status === 'actif')
  const capitalDu = round2(
    actifs.reduce((s, l) => s + l.remainingPrincipal, 0),
  )
  const interetsPeriodeDus = round2(
    actifs.reduce((s, l) => s + interestRemainingOnPeriod(normalizeLoan(l)), 0),
  )
  return {
    fondDeCaisse: round2(totals.fondDeCaisse),
    retourEnCaisse: share.retourEnCaisse,
    capitalDu,
    interetsPeriodeDus,
  }
}
