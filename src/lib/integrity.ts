import {
  aidToReplenish,
  ensureAidBalances,
} from './aidFund'
import {
  computePotShareSummary,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import {
  computeRetourCoverPlan,
  computeRetourEnCaisseBalance,
  potTotalWithRetour,
} from './retourEnCaisse'
import {
  interestRemainingOnPeriod,
  normalizeLoan,
  outstandingLoans,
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
  epargne: number
  /** Reliquat du pot de la séance courante */
  retourEnCaisse: number
  /** Solde cumulé disponible pour les mois suivants */
  retourEnCaisseSolde: number
  capitalDu: number
  interetsPeriodeDus: number
}

export function runIntegrityChecks(
  state: AppState,
  session: MonthSession,
): IntegrityCheck[] {
  const checks: IntegrityCheck[] = []
  const totals = sessionTotals(session)
  const potTotal = potTotalWithRetour(session)
  const share = computePotShareSummary(session, potTotal)
  const expectedPot = round2(
    totals.cotisation + (session.retourEnCaisseUsed || 0),
  )

  // Pot = cotisations + prélèvement retour en caisse
  const potDelta = round2(Math.abs(potTotal - expectedPot))
  checks.push({
    id: 'pot-equals-cotisations',
    label: 'Cotisation = versements + retour prélevé',
    level: potDelta < 0.02 ? 'ok' : 'warn',
    detail:
      potDelta < 0.02
        ? `Cotisation cohérente : ${potTotal.toFixed(2)} €`
        : `Écart ${potDelta.toFixed(2)} € sur la cotisation`,
    blocking: false,
  })

  // Σ souhaits ≤ cotisation (sinon couvrir via retour en caisse des mois précédents)
  const coverPlan = computeRetourCoverPlan(state.sessions, session)
  checks.push({
    id: 'wishes-within-pot',
    label: 'Souhaits ≤ cotisation (+ retour en caisse)',
    level: share.overAllocated ? 'warn' : 'ok',
    detail: share.overAllocated
      ? coverPlan.fullyCoverable
        ? `Dépassement de ${coverPlan.deficit.toFixed(2)} € — couvrable par le retour en caisse`
        : `Dépassement de ${coverPlan.deficit.toFixed(2)} € — retour dispo ${coverPlan.available.toFixed(2)} € (manque ${coverPlan.uncovered.toFixed(2)} €)`
      : `Parts ${share.allocated.toFixed(2)} € / cotisation ${share.potTotal.toFixed(2)} €` +
        ((session.retourEnCaisseUsed || 0) > 0.009
          ? ` (dont retour ${Number(session.retourEnCaisseUsed).toFixed(2)} €)`
          : ''),
    blocking: false,
  })

  // Au moins une cotisation
  const hasCotisation = session.entries.some((e) => (e.cotisation || 0) > 0)
  checks.push({
    id: 'has-cotisation',
    label: 'Au moins une cotisation saisie',
    level: hasCotisation ? 'ok' : 'warn',
    detail: hasCotisation
      ? `Total cotisations ${totals.cotisation.toFixed(2)} €`
      : 'Aucune cotisation saisie pour cette séance',
    blocking: false,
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
      level: 'warn',
      detail: `${negative.length} membre(s) en solde négatif`,
      blocking: false,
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
    level: loanIncoherent > 0 ? 'warn' : 'ok',
    detail:
      loanIncoherent > 0
        ? `${loanIncoherent} emprunt(s) incohérent(s)`
        : 'Tous les emprunts sont cohérents',
    blocking: false,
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

/** La clôture est toujours autorisée — les contrôles sont informatifs. */
export function canCloseSession(_checks: IntegrityCheck[]): boolean {
  return true
}

export function computeCashPosition(
  state: AppState,
  session: MonthSession,
): CashPosition {
  const totals = sessionTotals(session)
  const share = computePotShareSummary(session, potTotalWithRetour(session))
  const actifs = outstandingLoans(state.loans)
  const capitalDu = round2(
    actifs.reduce((s, l) => s + l.remainingPrincipal, 0),
  )
  const interetsPeriodeDus = round2(
    actifs.reduce((s, l) => s + interestRemainingOnPeriod(normalizeLoan(l)), 0),
  )
  return {
    fondDeCaisse: round2(totals.fondDeCaisse),
    epargne: round2(totals.epargne),
    retourEnCaisse: share.retourEnCaisse,
    retourEnCaisseSolde: computeRetourEnCaisseBalance(state.sessions),
    capitalDu,
    interetsPeriodeDus,
  }
}
