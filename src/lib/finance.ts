import {
  INTEREST_RATE,
  LOAN_DURATION_MONTHS,
  type Loan,
  type LoanPayment,
  type Member,
  type MemberEntry,
  type MonthSession,
  type YearEndLine,
  type YearEndSettlement,
} from '../types'
import { uid } from './storage'

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function emptyEntry(memberId: string): MemberEntry {
  return {
    memberId,
    cotisation: 0,
    repas: 0,
    projet: 0,
    fondDeCaisse: 0,
    emprunt: 0,
    remboursement: 0,
  }
}

export function createSession(
  year: number,
  month: number,
  day: number,
  members: Member[],
): MonthSession {
  return {
    id: uid(),
    year,
    month,
    day,
    beneficiaryId: null,
    entries: members.map((m) => emptyEntry(m.id)),
    compteRendu: '',
  }
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate)
  d.setMonth(d.getMonth() + months)
  return d.toISOString().slice(0, 10)
}

export function sessionDateIso(session: MonthSession): string {
  const m = String(session.month).padStart(2, '0')
  const d = String(session.day).padStart(2, '0')
  return `${session.year}-${m}-${d}`
}

/** Intérêt courant = 5 % du capital restant */
export function interestOnRemaining(loan: Loan): number {
  return round2(loan.remainingPrincipal * loan.interestRate)
}

/** Total encore dû = capital restant + 5 % */
export function totalDue(loan: Loan): number {
  return round2(loan.remainingPrincipal + interestOnRemaining(loan))
}

export function createLoan(
  memberId: string,
  sessionId: string,
  amount: number,
  borrowDate: string,
): Loan {
  return {
    id: uid(),
    memberId,
    sessionId,
    originalAmount: amount,
    remainingPrincipal: amount,
    interestRate: INTEREST_RATE,
    borrowDate,
    dueDate: addMonths(borrowDate, LOAN_DURATION_MONTHS),
    status: amount > 0 ? 'actif' : 'rembourse',
    payments: [],
  }
}

/**
 * Applique un paiement (partiel ou total) au prorata capital / intérêt.
 * Après paiement, l'intérêt des mois suivants = 5 % du nouveau capital restant.
 */
export function applyPaymentToLoan(
  loan: Loan,
  amount: number,
  sessionId: string,
  date: string,
): Loan {
  if (amount <= 0 || loan.remainingPrincipal <= 0) return loan

  const due = totalDue(loan)
  const pay = Math.min(round2(amount), due)
  if (pay <= 0) return loan

  const share = pay / due
  const principalPaid = round2(loan.remainingPrincipal * share)
  const interestPaid = round2(pay - principalPaid)
  const remainingPrincipal = round2(loan.remainingPrincipal - principalPaid)

  const payment: LoanPayment = {
    id: uid(),
    sessionId,
    date,
    amount: pay,
    principalPaid,
    interestPaid,
  }

  const fullyPaid = remainingPrincipal <= 0.009

  return {
    ...loan,
    remainingPrincipal: fullyPaid ? 0 : remainingPrincipal,
    payments: [...loan.payments, payment],
    status: fullyPaid ? 'rembourse' : 'actif',
    repaidAt: fullyPaid ? date : undefined,
  }
}

/** Rejoue les paiements d'un emprunt après modification du capital initial */
export function rebuildLoanFromScratch(
  loan: Loan,
  originalAmount: number,
): Loan {
  let next: Loan = {
    ...loan,
    originalAmount,
    remainingPrincipal: originalAmount,
    status: originalAmount > 0 ? 'actif' : 'rembourse',
    repaidAt: undefined,
    payments: [],
  }

  for (const p of loan.payments) {
    next = applyPaymentToLoan(next, p.amount, p.sessionId, p.date)
  }

  return next
}

/**
 * Synchronise la colonne Emprunt d'une réunion avec l'emprunt lié.
 * Un emprunt = une ligne réunion × membre.
 */
export function syncBorrowForSession(
  loans: Loan[],
  memberId: string,
  session: MonthSession,
  amount: number,
): Loan[] {
  const borrowDate = sessionDateIso(session)
  const existing = loans.find(
    (l) => l.memberId === memberId && l.sessionId === session.id,
  )

  if (amount <= 0) {
    if (!existing) return loans
    // Annulation seulement s'il n'y a pas encore de remboursement
    if (existing.payments.length === 0) {
      return loans.filter((l) => l.id !== existing.id)
    }
    return loans
  }

  if (!existing) {
    return [...loans, createLoan(memberId, session.id, amount, borrowDate)]
  }

  return loans.map((l) =>
    l.id === existing.id ? rebuildLoanFromScratch(l, amount) : l,
  )
}

/**
 * Synchronise la colonne Remboursement : le montant saisi = total payé
 * sur cette réunion, réparti sur les emprunts actifs du membre (plus anciens d'abord).
 */
export function syncRepaymentForSession(
  loans: Loan[],
  memberId: string,
  session: MonthSession,
  amount: number,
): Loan[] {
  const date = sessionDateIso(session)
  const target = Math.max(0, round2(amount))

  // 1. Retirer les anciens paiements de cette réunion et restaurer le capital
  let working = loans.map((loan) => {
    if (loan.memberId !== memberId) return loan
    const kept = loan.payments.filter((p) => p.sessionId !== session.id)
    const removed = loan.payments.filter((p) => p.sessionId === session.id)
    if (removed.length === 0) return loan

    const principalRestored = round2(
      removed.reduce((s, p) => s + p.principalPaid, 0),
    )
    const remainingPrincipal = round2(loan.remainingPrincipal + principalRestored)
    return {
      ...loan,
      remainingPrincipal,
      payments: kept,
      status: remainingPrincipal > 0 ? ('actif' as const) : loan.status,
      repaidAt: remainingPrincipal > 0 ? undefined : loan.repaidAt,
    }
  })

  if (target <= 0) return working

  // 2. Appliquer le nouveau montant sur les emprunts actifs (FIFO)
  let left = target
  const order = [...working]
    .filter((l) => l.memberId === memberId && l.remainingPrincipal > 0)
    .sort((a, b) => a.borrowDate.localeCompare(b.borrowDate) || a.id.localeCompare(b.id))

  for (const loan of order) {
    if (left <= 0) break
    const due = totalDue(loan)
    const pay = Math.min(left, due)
    working = working.map((l) =>
      l.id === loan.id ? applyPaymentToLoan(l, pay, session.id, date) : l,
    )
    left = round2(left - pay)
  }

  return working
}

export function sessionTotals(session: MonthSession) {
  return session.entries.reduce(
    (acc, e) => ({
      cotisation: acc.cotisation + e.cotisation,
      repas: acc.repas + e.repas,
      projet: acc.projet + e.projet,
      fondDeCaisse: acc.fondDeCaisse + e.fondDeCaisse,
      emprunt: acc.emprunt + e.emprunt,
      remboursement: acc.remboursement + e.remboursement,
    }),
    {
      cotisation: 0,
      repas: 0,
      projet: 0,
      fondDeCaisse: 0,
      emprunt: 0,
      remboursement: 0,
    },
  )
}

export function annualSavingsByMember(
  sessions: MonthSession[],
  year: number,
): Map<string, number> {
  const map = new Map<string, number>()
  for (const session of sessions) {
    if (session.year !== year) continue
    for (const entry of session.entries) {
      const prev = map.get(entry.memberId) ?? 0
      map.set(entry.memberId, prev + (entry.fondDeCaisse || 0))
    }
  }
  return map
}

/** Intérêts encaissés dans l'année (parts d'intérêt des remboursements) */
export function annualInterestPool(loans: Loan[], year: number): number {
  let sum = 0
  for (const loan of loans) {
    for (const p of loan.payments) {
      if (p.date.startsWith(String(year))) {
        sum += p.interestPaid
      }
    }
  }
  return round2(sum)
}

export function computeYearEndSettlement(
  year: number,
  members: Member[],
  sessions: MonthSession[],
  loans: Loan[],
  existing?: YearEndSettlement,
): YearEndSettlement {
  const savings = annualSavingsByMember(sessions, year)
  const interestPool = annualInterestPool(loans, year)
  const totalEpargne = round2(
    members.reduce((sum, m) => sum + (savings.get(m.id) ?? 0), 0),
  )

  const lines: YearEndLine[] = members.map((m) => {
    const epargneVersee = round2(savings.get(m.id) ?? 0)
    let interetEngendre = 0
    if (interestPool > 0 && totalEpargne > 0) {
      interetEngendre = round2((interestPool * epargneVersee) / totalEpargne)
    } else if (interestPool > 0 && totalEpargne <= 0 && members.length > 0) {
      interetEngendre = round2(interestPool / members.length)
    }
    return {
      memberId: m.id,
      epargneVersee,
      interetEngendre,
      total: round2(epargneVersee + interetEngendre),
    }
  })

  const allocatedInterets = round2(lines.reduce((s, l) => s + l.interetEngendre, 0))
  const remainder = round2(interestPool - allocatedInterets)
  if (remainder !== 0 && lines.length > 0) {
    const target = [...lines].sort((a, b) => b.epargneVersee - a.epargneVersee)[0]
    target.interetEngendre = round2(target.interetEngendre + remainder)
    target.total = round2(target.epargneVersee + target.interetEngendre)
  }

  return {
    year,
    verse: existing?.verse ?? false,
    verseAt: existing?.verseAt,
    lines,
    totalEpargne,
    totalInterets: round2(lines.reduce((s, l) => s + l.interetEngendre, 0)),
    totalGeneral: round2(lines.reduce((s, l) => s + l.total, 0)),
  }
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
  }).format(value)
}

export function formatDateFr(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function isOverdue(loan: Loan, today = new Date()): boolean {
  if (loan.status !== 'actif') return false
  const due = new Date(loan.dueDate)
  due.setHours(23, 59, 59, 999)
  return today > due
}

export function interestCollected(loan: Loan): number {
  return round2(loan.payments.reduce((s, p) => s + p.interestPaid, 0))
}
