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
    epargne: 0,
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

function sessionActivityScore(session: MonthSession): number {
  const cot = session.entries.reduce((s, e) => s + (e.cotisation || 0), 0)
  const bens = (session.beneficiaries ?? []).length
  const used = session.retourEnCaisseUsed || 0
  const credited = session.retourEnCaisseCredited || 0
  return (
    (session.closed ? 1_000_000 : 0) +
    cot * 10 +
    bens * 1000 +
    used +
    credited +
    (session.compteRendu ? 50 : 0)
  )
}

/**
 * Une seule séance par mois (année sur 12 mois, pas de doublons).
 * En cas de conflit, on garde la plus « remplie » / clôturée.
 */
export function dedupeSessionsByMonth(sessions: MonthSession[]): MonthSession[] {
  const best = new Map<string, MonthSession>()
  for (const s of sessions) {
    const key = `${s.year}-${String(s.month).padStart(2, '0')}`
    const prev = best.get(key)
    if (!prev || sessionActivityScore(s) > sessionActivityScore(prev)) {
      best.set(key, s)
    }
  }
  return [...best.values()].sort(
    (a, b) =>
      a.year - b.year ||
      a.month - b.month ||
      a.day - b.day ||
      a.id.localeCompare(b.id),
  )
}

/** Trouve la séance du mois (ignore le jour). */
export function findSessionByYearMonth(
  sessions: MonthSession[],
  year: number,
  month: number,
): MonthSession | undefined {
  return sessions.find((s) => s.year === year && s.month === month)
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(isoDate)
  d.setMonth(d.getMonth() + months)
  return d.toISOString().slice(0, 10)
}

/** Clé année-mois (YYYY-MM) — le jour n'entre pas dans le calcul d'intérêts */
export function yearMonthKey(isoDate: string): string {
  return isoDate.slice(0, 7)
}

/** Compare deux dates sur l'année-mois uniquement (ignore le jour) */
export function yearMonthLte(a: string, b: string): boolean {
  return yearMonthKey(a) <= yearMonthKey(b)
}

export function sessionDateIso(session: MonthSession): string {
  const m = String(session.month).padStart(2, '0')
  const d = String(session.day).padStart(2, '0')
  return `${session.year}-${m}-${d}`
}

/** Intérêt théorique à 5 % du capital restant */
export function interestOnRemaining(loan: Loan): number {
  return round2(loan.remainingPrincipal * (loan.interestRate ?? INTEREST_RATE))
}

/** Intérêts encore dus = cumul généré − déjà versé */
export function interestRemainingOnPeriod(loan: Loan): number {
  const due = round2(loan.currentPeriodInterest ?? 0)
  const paid = round2(loan.currentPeriodInterestPaid ?? 0)
  return round2(Math.max(0, due - paid))
}

/** Total encore dû = capital restant + intérêts cumulés dus */
export function totalDue(loan: Loan): number {
  return round2(loan.remainingPrincipal + interestRemainingOnPeriod(loan))
}

/**
 * Emprunt intégralement remboursé : plus de capital ni d'intérêts à devoir.
 * Ces prêts sont exclus des listes, alertes et bilans « en cours ».
 */
export function isLoanFullyRepaid(loan: Loan): boolean {
  const n = normalizeLoan(loan)
  return n.remainingPrincipal <= 0.009 && interestRemainingOnPeriod(n) <= 0.009
}

/** Emprunts encore à suivre (à collecter / afficher) */
export function outstandingLoans(loans: Loan[]): Loan[] {
  return loans.filter((l) => !isLoanFullyRepaid(l))
}

function periodInterestForPrincipal(principal: number, rate: number): number {
  return round2(Math.max(0, principal) * rate)
}

/**
 * Nombre de périodes de 2 mois depuis l'emprunt (0 = mois d'emprunt).
 * Seul le mois compte : emprunt en juillet → nov. = 2 périodes écoulées après la 1ʳᵉ.
 */
export function loanPeriodsElapsed(borrowDate: string, asOfDate: string): number {
  if (yearMonthKey(asOfDate) < yearMonthKey(borrowDate)) return 0
  const a = new Date(borrowDate)
  const b = new Date(asOfDate)
  const months =
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  return Math.max(0, Math.floor(months / LOAN_DURATION_MONTHS))
}

export function normalizeLoan(loan: Loan): Loan {
  const rate = loan.interestRate ?? INTEREST_RATE
  return {
    ...loan,
    interestRate: rate,
    remainingPrincipal: round2(loan.remainingPrincipal),
    currentPeriodInterest: round2(
      Number.isFinite(loan.currentPeriodInterest)
        ? loan.currentPeriodInterest
        : 0,
    ),
    currentPeriodInterestPaid: round2(loan.currentPeriodInterestPaid ?? 0),
  }
}

export function createLoan(
  memberId: string,
  sessionId: string,
  amount: number,
  borrowDate: string,
  asOfDate = borrowDate,
): Loan {
  const principal = round2(amount)
  const base: Loan = {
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
    currentPeriodInterest: 0,
    currentPeriodInterestPaid: 0,
  }
  return rebuildLoanFromScratch(base, principal, asOfDate)
}

function sortPayments(payments: LoanPayment[]): LoanPayment[] {
  return [...payments].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  )
}

/**
 * Rejoue l'emprunt : tous les 2 mois calendaires depuis le mois d'emprunt
 * (le jour n'importe pas), si du capital reste → +5 % d'intérêts cumulés.
 * Les remboursements d'intérêts diminuent le cumul dû.
 */
export function rebuildLoanFromScratch(
  loan: Loan,
  originalAmount: number,
  asOfDate?: string,
): Loan {
  const rate = loan.interestRate ?? INTEREST_RATE
  const borrowDate = loan.borrowDate
  const payments = sortPayments(loan.payments)
  const lastPay = payments.reduce(
    (max, p) => (p.date > max ? p.date : max),
    borrowDate,
  )
  const asOf =
    asOfDate && yearMonthKey(asOfDate) >= yearMonthKey(lastPay)
      ? asOfDate
      : lastPay

  let remaining = round2(Math.max(0, originalAmount))
  let interestAccrued = 0
  let interestPaidTotal = 0
  let nextBoundary = borrowDate
  const keptPayments: LoanPayment[] = []

  const accrueUntil = (untilDate: string) => {
    // Comparaison année-mois uniquement (ex. 19/07 et 15/11 → juil. + sept. + nov.)
    // 5 % de la somme empruntée (montant initial), tous les 2 mois, tant que le capital n'est pas soldé.
    while (yearMonthLte(nextBoundary, untilDate)) {
      if (remaining > 0.009) {
        interestAccrued = round2(
          interestAccrued +
            periodInterestForPrincipal(originalAmount, rate),
        )
      }
      nextBoundary = addMonths(nextBoundary, LOAN_DURATION_MONTHS)
    }
  }

  // Première période à la date d'emprunt
  accrueUntil(borrowDate)

  for (const p of payments) {
    // Générer les intérêts de toutes les périodes atteintes avant/au paiement
    accrueUntil(p.date)

    const isInterest =
      p.kind === 'interest' || (p.interestPaid > 0 && (p.principalPaid || 0) <= 0)
    const isPrincipal =
      p.kind === 'principal' ||
      ((p.principalPaid || 0) > 0 && (p.interestPaid || 0) <= 0)

    if (isInterest) {
      const want = round2(p.interestPaid || p.amount || 0)
      const due = round2(Math.max(0, interestAccrued - interestPaidTotal))
      const pay = round2(Math.min(want, due))
      if (pay > 0.009) {
        interestPaidTotal = round2(interestPaidTotal + pay)
        keptPayments.push({
          ...p,
          amount: pay,
          principalPaid: 0,
          interestPaid: pay,
          kind: 'interest',
          extended: false,
        })
      }
    } else if (isPrincipal) {
      const want = round2(p.principalPaid || p.amount || 0)
      const pay = round2(Math.min(want, remaining))
      if (pay > 0.009) {
        remaining = round2(Math.max(0, remaining - pay))
        keptPayments.push({
          ...p,
          amount: pay,
          principalPaid: pay,
          interestPaid: 0,
          kind: 'principal',
        })
      }
    } else {
      // Ancien mixte : capital puis intérêts
      const pr = round2(p.principalPaid || 0)
      const ir = round2(p.interestPaid || 0)
      if (pr > 0.009) {
        const pay = round2(Math.min(pr, remaining))
        remaining = round2(Math.max(0, remaining - pay))
        keptPayments.push({
          id: p.id,
          sessionId: p.sessionId,
          date: p.date,
          amount: pay,
          principalPaid: pay,
          interestPaid: 0,
          kind: 'principal',
        })
      }
      if (ir > 0.009) {
        const due = round2(Math.max(0, interestAccrued - interestPaidTotal))
        const pay = round2(Math.min(ir, due))
        interestPaidTotal = round2(interestPaidTotal + pay)
        keptPayments.push({
          id: `${p.id}-i`,
          sessionId: p.sessionId,
          date: p.date,
          amount: pay,
          principalPaid: 0,
          interestPaid: pay,
          kind: 'interest',
        })
      }
    }
  }

  // Périodes jusqu'à la date de référence (séance courante / aujourd'hui)
  accrueUntil(asOf)

  const settled =
    remaining <= 0.009 &&
    round2(Math.max(0, interestAccrued - interestPaidTotal)) <= 0.009

  return {
    ...loan,
    originalAmount: round2(originalAmount),
    remainingPrincipal: remaining <= 0.009 ? 0 : remaining,
    interestRate: rate,
    dueDate: nextBoundary,
    payments: keptPayments,
    currentPeriodInterest: interestAccrued,
    currentPeriodInterestPaid: interestPaidTotal,
    status: settled ? 'rembourse' : 'actif',
    repaidAt: settled
      ? payments[payments.length - 1]?.date || asOf
      : undefined,
  }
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
  if (amount <= 0) return rebuildLoanFromScratch(loan, loan.originalAmount, date)
  const payment: LoanPayment = {
    id: uid(),
    sessionId,
    date,
    amount: round2(amount),
    principalPaid: round2(amount),
    interestPaid: 0,
    kind: 'principal',
  }
  return rebuildLoanFromScratch(
    { ...loan, payments: [...loan.payments, payment] },
    loan.originalAmount,
    date,
  )
}

/**
 * Paiement d'intérêts cumulés (colonne Remboursement intérêt).
 * N'ouvre plus une nouvelle période : les périodes sont calendaires (tous les 2 mois).
 */
export function applyInterestPayment(
  loan: Loan,
  amount: number,
  sessionId: string,
  date: string,
): Loan {
  if (amount <= 0) return rebuildLoanFromScratch(loan, loan.originalAmount, date)
  const payment: LoanPayment = {
    id: uid(),
    sessionId,
    date,
    amount: round2(amount),
    principalPaid: 0,
    interestPaid: round2(amount),
    kind: 'interest',
    extended: false,
  }
  return rebuildLoanFromScratch(
    { ...loan, payments: [...loan.payments, payment] },
    loan.originalAmount,
    date,
  )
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

/** Recalcule tous les emprunts jusqu'à une date (cumul 5 % / 2 mois). */
export function accrueLoansToDate(loans: Loan[], asOfDate: string): Loan[] {
  return loans.map((l) =>
    rebuildLoanFromScratch(normalizeLoan(l), l.originalAmount, asOfDate),
  )
}

export function latestSessionAsOfDate(sessions: MonthSession[]): string {
  if (sessions.length === 0) {
    return new Date().toISOString().slice(0, 10)
  }
  const ordered = [...sessions].sort(
    (a, b) =>
      a.year - b.year ||
      a.month - b.month ||
      a.day - b.day ||
      a.id.localeCompare(b.id),
  )
  return sessionDateIso(ordered[ordered.length - 1])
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
    loan.payments.reduce((max, p) => (p.date > max ? p.date : max), loan.borrowDate),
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
 * Synchronise la colonne Remboursement intérêt (intérêts cumulés 5 % / 2 mois).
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
        !isLoanFullyRepaid(l) &&
        interestRemainingOnPeriod(l) > 0,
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
      epargne: acc.epargne + (e.epargne || 0),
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
      epargne: 0,
      emprunt: 0,
      remboursement: 0,
      remboursementInteret: 0,
    },
  )
}

/** Épargne annuelle = somme de la colonne Épargne (pas le fond de caisse) */
export function annualSavingsByMember(
  sessions: MonthSession[],
  year: number,
): Map<string, number> {
  const map = new Map<string, number>()
  for (const session of sessions) {
    if (session.year !== year) continue
    for (const entry of session.entries) {
      const prev = map.get(entry.memberId) ?? 0
      map.set(entry.memberId, prev + (entry.epargne || 0))
    }
  }
  return map
}

/**
 * Pool d'intérêts de l'année = total des intérêts générés sur chaque emprunt
 * (5 % de la somme empruntée tous les 2 mois), pas seulement les intérêts déjà versés.
 */
export function annualInterestPool(loans: Loan[], year: number): number {
  return round2(
    loans
      .filter((l) => String(l.borrowDate || '').startsWith(String(year)))
      .reduce((sum, l) => sum + Number(l.currentPeriodInterest || 0), 0),
  )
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

  // Intérêts attribués uniquement aux épargnants, au prorata de leur épargne
  const lines: YearEndLine[] = members.map((m) => {
    const epargneVersee = round2(savings.get(m.id) ?? 0)
    const interetEngendre =
      interestPool > 0 && totalEpargne > 0 && epargneVersee > 0.009
        ? round2((interestPool * epargneVersee) / totalEpargne)
        : 0
    return {
      memberId: m.id,
      epargneVersee,
      interetEngendre,
      total: round2(epargneVersee + interetEngendre),
    }
  })

  const allocatedInterets = round2(lines.reduce((s, l) => s + l.interetEngendre, 0))
  const remainder = round2(interestPool - allocatedInterets)
  const savers = lines.filter((l) => l.epargneVersee > 0.009)
  if (remainder !== 0 && savers.length > 0) {
    const target = [...savers].sort((a, b) => b.epargneVersee - a.epargneVersee)[0]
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
  if (isLoanFullyRepaid(loan)) return false
  const due = new Date(loan.dueDate)
  due.setHours(23, 59, 59, 999)
  return today > due
}

export function interestCollected(loan: Loan): number {
  return round2(loan.payments.reduce((s, p) => s + p.interestPaid, 0))
}
