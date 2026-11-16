import {
  computePotShareSummary,
  formatBeneficiariesLabel,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import { round2, sessionTotals } from './finance'
import { displayName } from './members'
import {
  MONTHS_FR,
  emptySessionBureau,
  type AidEvent,
  type Loan,
  type Member,
  type MonthSession,
  type SessionBureau,
} from '../types'

export interface PreviousMonthRecap {
  session: MonthSession
  label: string
  totals: ReturnType<typeof sessionTotals>
  retourEnCaisse: number
  potAllocated: number
  potTotal: number
  beneficiariesLabel: string
  bureau: SessionBureau
  bureauLabels: {
    president: string
    tresorier: string
    censeur: string
    commissaire: string
  }
  empruntsCrees: number
  empruntsMontant: number
  remboursementsCapital: number
  remboursementsInteret: number
  aidEvents: AidEvent[]
  compteRendu: string
}

function sessionOrder(a: MonthSession, b: MonthSession): number {
  return a.year - b.year || a.month - b.month || a.day - b.day || a.id.localeCompare(b.id)
}

function nameOf(
  members: Member[],
  id: string | null | undefined,
): string {
  if (!id) return '—'
  const m = members.find((x) => x.id === id)
  return m ? displayName(m) : '—'
}

/** Séance immédiatement antérieure à la séance courante. */
export function findPreviousSession(
  sessions: MonthSession[],
  current: MonthSession,
): MonthSession | null {
  const earlier = sessions
    .filter((s) => sessionOrder(s, current) < 0)
    .sort(sessionOrder)
  return earlier.length ? earlier[earlier.length - 1] : null
}

export function buildPreviousMonthRecap(
  previous: MonthSession,
  members: Member[],
  loans: Loan[],
  aidEvents: AidEvent[],
): PreviousMonthRecap {
  const totals = sessionTotals(previous)
  const share = computePotShareSummary(
    previous,
    round2(totals.cotisation + (previous.retourEnCaisseUsed || 0)),
  )
  const bureau = previous.bureau ?? emptySessionBureau()
  const dateIso = `${previous.year}-${String(previous.month).padStart(2, '0')}-${String(previous.day).padStart(2, '0')}`

  const loansCreated = loans.filter((l) => l.sessionId === previous.id)
  const rembCapital = round2(
    previous.entries.reduce((s, e) => s + (e.remboursement || 0), 0),
  )
  const rembInteret = round2(
    previous.entries.reduce((s, e) => s + (e.remboursementInteret || 0), 0),
  )

  const monthEvents = aidEvents.filter((e) => {
    if (e.year === previous.year && e.date.slice(5, 7) === String(previous.month).padStart(2, '0')) {
      return true
    }
    // fallback: same calendar month around session date
    return e.date.slice(0, 7) === dateIso.slice(0, 7)
  })

  return {
    session: previous,
    label: `${previous.day} ${MONTHS_FR[previous.month - 1]} ${previous.year}`,
    totals,
    retourEnCaisse: Math.max(0, share.remaining),
    potAllocated: share.allocated,
    potTotal: share.potTotal,
    beneficiariesLabel: formatBeneficiariesLabel(previous, members),
    bureau,
    bureauLabels: {
      president: nameOf(members, bureau.presidentId),
      tresorier: nameOf(members, bureau.tresorierId),
      censeur: nameOf(members, bureau.censeurId),
      commissaire: nameOf(members, bureau.commissaireId),
    },
    empruntsCrees: loansCreated.length,
    empruntsMontant: round2(
      loansCreated.reduce((s, l) => s + l.originalAmount, 0),
    ),
    remboursementsCapital: rembCapital,
    remboursementsInteret: rembInteret,
    aidEvents: monthEvents,
    compteRendu: previous.compteRendu?.trim() ?? '',
  }
}

export function potRetourEnCaisse(session: MonthSession): number {
  const share = computePotShareSummary(
    session,
    round2(
      sessionTotals(session).cotisation + (session.retourEnCaisseUsed || 0),
    ),
  )
  return share.overAllocated ? 0 : Math.max(0, share.remaining)
}

export function hasPostulants(session: MonthSession): boolean {
  return normalizeSessionBeneficiaries(session).length > 0
}
