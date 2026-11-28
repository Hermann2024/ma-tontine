import {
  MAX_COTISATION_BENEFICIARIES,
  type MonthSession,
  type PotBeneficiary,
} from '../types'
import { round2, sessionTotals } from './finance'
import { displayName } from './members'
import type { Member } from '../types'

export function normalizeSessionBeneficiaries(
  session: MonthSession,
  maxBeneficiaries = MAX_COTISATION_BENEFICIARIES,
): PotBeneficiary[] {
  if (Array.isArray(session.beneficiaries) && session.beneficiaries.length > 0) {
    return session.beneficiaries
      .filter((b) => b?.memberId)
      .slice(0, Math.max(1, maxBeneficiaries))
      .map((b) => ({
        memberId: String(b.memberId),
        amount: round2(Number(b.amount) || 0),
      }))
  }

  // Ancien format (1 seul bénéficiaire) : on le garde postulant,
  // sans lui attribuer automatiquement toute la cotisation collective.
  if (session.beneficiaryId) {
    return [{ memberId: session.beneficiaryId, amount: 0 }]
  }

  return []
}

export function withNormalizedBeneficiaries(
  session: MonthSession,
): MonthSession {
  return {
    ...session,
    beneficiaries: normalizeSessionBeneficiaries(session),
    beneficiaryId: null,
  }
}

export function isSessionBeneficiary(
  session: MonthSession,
  memberId: string,
): boolean {
  return normalizeSessionBeneficiaries(session).some(
    (b) => b.memberId === memberId,
  )
}

export function beneficiaryAmount(
  session: MonthSession,
  memberId: string,
): number {
  return (
    normalizeSessionBeneficiaries(session).find((b) => b.memberId === memberId)
      ?.amount ?? 0
  )
}

export function formatBeneficiariesLabel(
  session: MonthSession,
  members: Member[],
): string {
  const list = normalizeSessionBeneficiaries(session)
  if (list.length === 0) return 'Aucun'
  const map = new Map(members.map((m) => [m.id, m]))
  return list
    .map((b) => {
      const m = map.get(b.memberId)
      const name = m ? displayName(m) : '—'
      return `${name} (${round2(b.amount).toFixed(2)} €)`
    })
    .join(' · ')
}

export interface PotShareSummary {
  potTotal: number
  allocated: number
  remaining: number
  /** Pot non pris par les postulants → retour en caisse */
  retourEnCaisse: number
  /** true si rien n'est trop attribué (reste 0 = tout pris, reste > 0 = retour caisse) */
  balanced: boolean
  overAllocated: boolean
}

/**
 * Pot à partager = STRICTEMENT la somme des cotisations de tous les membres.
 * Les « souhaits » (parts postulants) n'augmentent pas le pot ; ce sont des dons
 * prélevés sur ce total. Le reste non pris = retour en caisse.
 */
export function potTotalFromCotisations(session: MonthSession): number {
  return round2(sessionTotals(session).cotisation)
}

export function computePotShareSummary(
  session: MonthSession,
  potTotal = potTotalFromCotisations(session),
): PotShareSummary {
  const allocated = round2(
    normalizeSessionBeneficiaries(session).reduce((s, b) => s + (b.amount || 0), 0),
  )
  const total = round2(Math.max(0, potTotal))
  const remaining = round2(total - allocated)
  const overAllocated = remaining < -0.015
  const retourEnCaisse = overAllocated ? 0 : Math.max(0, remaining)
  return {
    potTotal: total,
    allocated,
    remaining,
    retourEnCaisse,
    balanced: !overAllocated,
    overAllocated,
  }
}

export function toggleBeneficiaryList(
  current: PotBeneficiary[],
  memberId: string,
  defaultAmount = 0,
  maxBeneficiaries = MAX_COTISATION_BENEFICIARIES,
): PotBeneficiary[] | { error: string } {
  const existing = current.find((b) => b.memberId === memberId)
  if (existing) {
    return current.filter((b) => b.memberId !== memberId)
  }
  const max = Math.max(1, maxBeneficiaries)
  if (current.length >= max) {
    return {
      error: `Maximum ${max} postulants par séance.`,
    }
  }
  return [...current, { memberId, amount: round2(defaultAmount) }]
}

export function setBeneficiaryAmountInList(
  current: PotBeneficiary[],
  memberId: string,
  amount: number,
): PotBeneficiary[] {
  return current.map((b) =>
    b.memberId === memberId
      ? { ...b, amount: round2(Math.max(0, amount)) }
      : b,
  )
}
