import {
  INTEREST_RATE,
  LOAN_DURATION_MONTHS,
  emptySessionBureau,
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
    remboursementInteret: 0,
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
    beneficiaries: [],
    bureau: emptySessionBureau(),
    entries: members.map((m) => emptyEntry(m.id)),
    compteRendu: '',
    closed: false,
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

/** Intérêt théorique à 5 % du capital restant (nouvelle période) */
export function interestOnRemaining(loan: Loan): number {
  return round2(loan.remainingPrincipal * loan.interestRate)
}

/** Intérêt encore dû sur la période en cours */
export function interestRemainingOnPeriod(loan: Loan): number {
  const due = round2(loan.currentPeriodInterest ?? interestOnRemaining(loan))
  const paid = round2(loan.currentPeriodInterestPaid ?? 0)
  return round2(Math.max(0, due - paid))
}

/** Total encore dû = capital restant + intérêts de la période */
export function totalDue(loan: Loan): number {
  return round2(loan.remainingPrincipal + interestRemainingOnPeriod(loan))
}

function periodInterestForPrincipal(principal: number, rate: number): number {
  return round2(Math.max(0, principal) * rate)
}

export function normalizeLoan(loan: Loan): Loan {
  const rate = loan.interestRate ?? INTEREST_RATE
  const remainingPrincipal = round2(loan.remainingPrincipal)
  const currentPeriodInterest =
    loan.currentPeriodInterest != null &&
    Number.isFinite(loan.currentPeriodInterest)
      ? round2(loan.currentPeriodInterest)
      : periodInterestForPrincipal(remainingPrincipal, rate)
  const currentPeriodInterestPaid = round2(
    loan.currentPeriodInterestPaid ?? 0,
  )
  return {
    ...loan,
    interestRate: rate,
    remainingPrincipal,
    currentPeriodInterest,
    currentPeriodInterestPaid,
  }
}

export function createLoan(
  memberId: string,
  sessionId: string,
  amount: number,
  borrowDate: string,
): Loan {
  const principal = round2(amount)
  return {
    id: uid(),
    memberId,
    sessionId,
    originalAmount: principal,
    remainingPrincipal: principal,
    interestRate: INTEREST_RATE,
    borrowDate,
    dueDate: addMonths(borrowDate, LOAN_DURATION_MONTHS),
    status: principal > 0 ? 'actif' : 'rembourse',
    payments: [],
    currentPeriodInterest: periodInterestForPrincipal(principal, INTEREST_RATE),
    currentPeriodInterestPaid: 0,
  }
}

function loanIsSettled(loan: Loan): boolean {
  return (
    loan.remainingPrincipal <= 0.009 && interestRemainingOnPeriod(loan) <= 0.009
  )
}

/**
 * Remboursement de capital uniquement (colonne Remboursement).
 */
export function applyPrincipalPayment(
  loan: Loan,
  amount: number,
  sessionId: string,
  date: string,
): Loan {
  const base = normalizeLoan(loan)
  if (amount <= 0 || base.remainingPrincipal <= 0) return base

  const principalPaid = round2(
    Math.min(round2(amount), base.remainingPrincipal),
  )
  if (principalPaid <= 0) return base

  const remainingPrincipal = round2(base.remainingPrincipal - principalPaid)
  const payment: LoanPayment = {
    id: uid(),
    sessionId,
    date,
    amount: principalPaid,
    principalPaid,
    interestPaid: 0,
    kind: 'principal',
  }

  let next: Loan = {
    ...base,
    remainingPrincipal: remainingPrincipal <= 0.009 ? 0 : remainingPrincipal,
    payments: [...base.payments, payment],
  }

  if (next.remainingPrincipal <= 0.009) {
    next = {
      ...next,
      remainingPrincipal: 0,
      currentPeriodInterest: interestRemainingOnPeriod(next),
      currentPeriodInterestPaid: 0,
    }
  }

  const settled = loanIsSettled(next)
  return {
    ...next,
    status: settled ? 'rembourse' : 'actif',
    repaidAt: settled ? date : undefined,
  }
}

/**
 * Paiement d'intérêts (colonne Remboursement intérêt).
 * Quand la période (5 %) est soldée → prolongation de 2 mois + nouveaux intérêts 5 %.
 */
export function applyInterestPayment(
  loan: Loan,
  amount: number,
  sessionId: string,
  date: string,
): Loan {
  let next = normalizeLoan(loan)
  let left = round2(amount)
  if (left <= 0) return next

  let applied = false

  while (left > 0.009) {
    let interestLeft = interestRemainingOnPeriod(next)
    if (interestLeft <= 0.009) {
      if (next.remainingPrincipal <= 0.009) break
      // Nouvelle période déjà ouverte sans paiement : rien à faire
      break
    }

    const pay = round2(Math.min(left, interestLeft))
    const periodPaid = round2(next.currentPeriodInterestPaid + pay)
    const periodComplete = periodPaid + 0.009 >= next.currentPeriodInterest
    left = round2(left - pay)
    applied = true

    const extendsLoan =
      periodComplete && next.remainingPrincipal > 0.009

    const payment: LoanPayment = {
      id: uid(),
      sessionId,
      date,
      amount: pay,
      principalPaid: 0,
      interestPaid: pay,
      kind: 'interest',
      extended: extendsLoan,
    }

    if (extendsLoan) {
      next = {
        ...next,
        payments: [...next.payments, payment],
        dueDate: addMonths(next.dueDate, LOAN_DURATION_MONTHS),
        currentPeriodInterest: periodInterestForPrincipal(
          next.remainingPrincipal,
          next.interestRate,
        ),
        currentPeriodInterestPaid: 0,
      }
    } else {
      next = {
        ...next,
        payments: [...next.payments, payment],
        currentPeriodInterestPaid: periodComplete
          ? next.currentPeriodInterest
          : periodPaid,
      }
    }
  }

  if (!applied) return normalizeLoan(loan)

  const settled = loanIsSettled(next)
  return {
    ...next,
    status: settled ? 'rembourse' : 'actif',
    repaidAt: settled ? date : undefined,
  }
}

/** @deprecated compat anciens paiements mixtes */
export function applyPaymentToLoan(
  loan: Loan,
  amount: number,
  sessionId: string,
  date: string,
): Loan {
  return applyPrincipalPayment(loan, amount, sessionId, date)
}

/** Rejoue les paiements d'un emprunt après modification du capital initial */
export function rebuildLoanFromScratch(
  loan: Loan,
  originalAmount: number,
): Loan {
  let next: Loan = {
    ...createLoan(loan.memberId, loan.sessionId, originalAmount, loan.borrowDate),
    id: loan.id,
  }

  for (const p of loan.payments) {
    if (p.kind === 'interest' || (p.interestPaid > 0 && p.principalPaid <= 0)) {
      next = applyInterestPayment(next, p.interestPaid || p.amount, p.sessionId, p.date)
    } else if (
      p.kind === 'principal' ||
      (p.principalPaid > 0 && p.interestPaid <= 0)
    ) {
      next = applyPrincipalPayment(
        next,
        p.principalPaid || p.amount,
        p.sessionId,
        p.date,
      )
    } else {
      // Ancien format mixte : capital puis intérêts
      if (p.principalPaid > 0) {
        next = applyPrincipalPayment(next, p.principalPaid, p.sessionId, p.date)
      }
      if (p.interestPaid > 0) {
        next = applyInterestPayment(next, p.interestPaid, p.sessionId, p.date)
      }
    }
  }

  return next
}

/**
 * Retire les paiements d'une réunion d'un certain type, puis reconstruit l'emprunt.
 */
function stripSessionPaymentsAndRebuild(
  loan: Loan,
  sessionId: string,
  kind: 'principal' | 'interest',
): Loan {
  const kept: LoanPayment[] = []
  let changed = false

  for (const p of loan.payments) {
    if (p.sessionId !== sessionId) {
      kept.push(p)
      continue
    }
    if (p.kind === kind) {
      changed = true
      continue
    }
    if (p.kind === 'principal' || p.kind === 'interest') {
      kept.push(p)
      continue
    }
    // Ancien paiement mixte / non typé
    if (kind === 'principal') {
      changed = true
      if ((p.interestPaid ?? 0) > 0) {
        kept.push({
          ...p,
          amount: p.interestPaid,
          principalPaid: 0,
          kind: 'interest',
        })
      }
    } else {
      changed = true
      if ((p.principalPaid ?? 0) > 0) {
        kept.push({
          ...p,
          amount: p.principalPaid,
          interestPaid: 0,
          kind: 'principal',
        })
      } else if ((p.interestPaid ?? 0) <= 0 && p.amount > 0) {
        // Tout était capital dans l'ancien modèle mixte sans détail
        continue
      } else {
        kept.push(p)
        changed = false
      }
    }
  }

  if (!changed) return normalizeLoan(loan)
  return rebuildLoanFromScratch(
    { ...loan, payments: kept },
    loan.originalAmount,
  )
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
 * Synchronise la colonne Remboursement (capital) sur les emprunts du membre (FIFO).
 */
export function syncRepaymentForSession(
  loans: Loan[],
  memberId: string,
  session: MonthSession,
  amount: number,
): Loan[] {
  const date = sessionDateIso(session)
  const target = Math.max(0, round2(amount))

  let working = loans.map((loan) =>
    loan.memberId === memberId
      ? stripSessionPaymentsAndRebuild(loan, session.id, 'principal')
      : loan,
  )

  if (target <= 0) return working

  let left = target
  const order = [...working]
    .filter((l) => l.memberId === memberId && l.remainingPrincipal > 0)
    .sort(
      (a, b) =>
        a.borrowDate.localeCompare(b.borrowDate) || a.id.localeCompare(b.id),
    )

  for (const loan of order) {
    if (left <= 0) break
    const pay = Math.min(left, loan.remainingPrincipal)
    working = working.map((l) =>
      l.id === loan.id
        ? applyPrincipalPayment(l, pay, session.id, date)
        : l,
    )
    left = round2(left - pay)
  }

  return working
}

/**
 * Synchronise la colonne Remboursement intérêt (5 % / période, prolongation).
 */
export function syncInterestRepaymentForSession(
  loans: Loan[],
  memberId: string,
  session: MonthSession,
  amount: number,
): Loan[] {
  const date = sessionDateIso(session)
  const target = Math.max(0, round2(amount))

  let working = loans.map((loan) =>
    loan.memberId === memberId
      ? stripSessionPaymentsAndRebuild(loan, session.id, 'interest')
      : loan,
  )

  if (target <= 0) return working

  let left = target
  const order = [...working]
    .filter(
      (l) =>
        l.memberId === memberId &&
        l.status === 'actif' &&
        (l.remainingPrincipal > 0 || interestRemainingOnPeriod(l) > 0),
    )
    .sort(
      (a, b) =>
        a.borrowDate.localeCompare(b.borrowDate) || a.id.localeCompare(b.id),
    )

  for (const loan of order) {
    if (left <= 0) break
    const before = working.find((l) => l.id === loan.id)!
    const dueInterest = interestRemainingOnPeriod(before)
    if (dueInterest <= 0) continue
    const pay = Math.min(left, dueInterest)
    working = working.map((l) =>
      l.id === loan.id
        ? applyInterestPayment(l, pay, session.id, date)
        : l,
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
      remboursement: acc.remboursement + (e.remboursement || 0),
      remboursementInteret:
        acc.remboursementInteret + (e.remboursementInteret || 0),
    }),
    {
      cotisation: 0,
      repas: 0,
      projet: 0,
      fondDeCaisse: 0,
      emprunt: 0,
      remboursement: 0,
      remboursementInteret: 0,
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
