import { aidToReplenish, ensureAidBalances } from './aidFund'
import { displayName } from './members'
import {
  findPreviousSession,
  potRetourEnCaisse,
} from './previousMonth'
import {
  interestRemainingOnPeriod,
  isLoanFullyRepaid,
  isOverdue,
  normalizeLoan,
} from './finance'
import type { AppState, MonthSession } from '../types'

export type AlertLevel = 'info' | 'warn' | 'danger'

export interface MetierAlert {
  id: string
  level: AlertLevel
  title: string
  detail: string
}

export function buildMetierAlerts(
  state: AppState,
  session: MonthSession,
): MetierAlert[] {
  const alerts: MetierAlert[] = []
  const members = state.members

  // Emprunts en retard (soldés exclus)
  for (const loan of state.loans) {
    if (isLoanFullyRepaid(loan)) continue
    const n = normalizeLoan(loan)
    if (!isOverdue(n)) continue
    const m = members.find((x) => x.id === n.memberId)
    const name = m ? displayName(m) : 'Membre'
    const interestLeft = interestRemainingOnPeriod(n)
    alerts.push({
      id: `loan-overdue-${n.id}`,
      level: 'danger',
      title: `Emprunt en retard — ${name}`,
      detail: `Échéance ${n.dueDate} · capital ${n.remainingPrincipal.toFixed(2)} € · intérêts dus ${interestLeft.toFixed(2)} €`,
    })
  }

  // Fond d'aide à recompléter
  const balances = ensureAidBalances(state.aidFundBalances, members)
  for (const m of members) {
    const need = aidToReplenish(balances[m.id] ?? 0)
    if (need > 0.009) {
      alerts.push({
        id: `aid-replenish-${m.id}`,
        level: 'warn',
        title: `Fond d’aide — ${displayName(m)}`,
        detail: `${need.toFixed(2)} € à recompléter`,
      })
    }
  }

  // Retour en caisse mois dernier
  const prev = findPreviousSession(state.sessions, session)
  if (prev) {
    const retour = potRetourEnCaisse(prev)
    if (retour > 0.009) {
      alerts.push({
        id: `retour-prev-${prev.id}`,
        level: 'info',
        title: 'Retour en caisse du mois dernier',
        detail: `${retour.toFixed(2)} € à rappeler (voir Infos mois dernier)`,
      })
    }
  }

  // Membres sans cotisation alors que d'autres ont cotisé
  const withCot = session.entries.filter((e) => (e.cotisation || 0) > 0)
  if (withCot.length > 0) {
    for (const e of session.entries) {
      if ((e.cotisation || 0) > 0) continue
      const m = members.find((x) => x.id === e.memberId)
      if (!m) continue
      alerts.push({
        id: `no-cot-${e.memberId}`,
        level: 'warn',
        title: `Pas de cotisation — ${displayName(m)}`,
        detail: 'D’autres membres ont déjà cotisé ce mois-ci',
      })
    }
  }

  // Séance précédente non clôturée alors qu'on est sur une séance plus récente
  if (prev && !prev.closed) {
    alerts.push({
      id: `prev-open-${prev.id}`,
      level: 'warn',
      title: 'Séance précédente non clôturée',
      detail: `${prev.day}/${prev.month}/${prev.year} est encore ouverte — risque de modification`,
    })
  }

  // Séance courante non clôturée avec activité
  if (!session.closed && withCot.length > 0) {
    alerts.push({
      id: `current-open-${session.id}`,
      level: 'info',
      title: 'Séance courante non clôturée',
      detail: 'Clôturez la séance après contrôle pour figer les chiffres',
    })
  }

  return alerts
}
