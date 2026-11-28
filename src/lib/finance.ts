import {
  DEFAULT_ASSOCIATION_SETTINGS,
  INTEREST_RATE,
  LOAN_DURATION_MONTHS,
  emptySessionBureau,
  type AssociationSettings,
  type Loan,
  type LoanPayment,
  type Member,
  type MemberEntry,
  type MonthSession,
  type YearEndLine,
  type YearEndSettlement,
} from '../types'
import { uid } from './storage'

export type LoanRuleOpts = {
  interestRate?: number
  periodMonths?: number
  interestAccruesFrom?: AssociationSettings['interestAccruesFrom']
}

function loanPeriodMonths(loan: Loan, opts?: LoanRuleOpts): number {
  const n = Number(
    opts?.periodMonths ?? loan.periodMonths ?? LOAN_DURATION_MONTHS,
  )
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : LOAN_DURATION_MONTHS
}

function loanRate(loan: Loan, opts?: LoanRuleOpts): number {
  const r = Number(opts?.interestRate ?? loan.interestRate ?? INTEREST_RATE)
  return Number.isFinite(r) && r >= 0 ? r : INTEREST_RATE
}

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
 * Nombre de périodes d'intérêts échues depuis l'emprunt.
 * La 1ʳᵉ période tombe à emprunt + 2 mois (ex. sept. → nov. = 1 période).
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
  const periodMonths = loanPeriodMonths(loan)
  return {
    ...loan,
    interestRate: rate,
    periodMonths,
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
  rules?: LoanRuleOpts,
): Loan {
  const principal = round2(amount)
  const interestRate = loanRate(
    { interestRate: rules?.interestRate ?? INTEREST_RATE } as Loan,
    rules,
  )
  const periodMonths = loanPeriodMonths(
    { periodMonths: rules?.periodMonths ?? LOAN_DURATION_MONTHS } as Loan,
    rules,
  )
  const base: Loan = {
    id: uid(),
    memberId,
    sessionId,
    originalAmount: principal,
    remainingPrincipal: principal,
    interestRate,
    periodMonths,
    borrowDate,
    dueDate: addMonths(borrowDate, periodMonths),
    status: principal > 0 ? 'actif' : 'rembourse',
    payments: [],
    currentPeriodInterest: 0,
    currentPeriodInterestPaid: 0,
  }
  return rebuildLoanFromScratch(base, principal, asOfDate, rules)
}

function sortPayments(payments: LoanPayment[]): LoanPayment[] {
  return [...payments].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  )
}

/**
 * Rejoue l'emprunt : 5 % du capital emprunté tous les N mois calendaires
 * (le jour n'importe pas), dès le mois d'emprunt (from_borrow) ou après
 * la 1ʳᵉ période (after_period), tant que le capital n'est pas soldé.
 * Ex. from_borrow : 200 € en septembre → 10 € dès septembre, puis nov., etc.
 * Les remboursements d'intérêts diminuent le cumul dû.
 */
export function rebuildLoanFromScratch(
  loan: Loan,
  originalAmount: number,
  asOfDate?: string,
  rules?: LoanRuleOpts,
): Loan {
  const rate = loanRate(loan, rules)
  const periodMonths = loanPeriodMonths(loan, rules)
  const accruesFrom =
    rules?.interestAccruesFrom ??
    DEFAULT_ASSOCIATION_SETTINGS.interestAccruesFrom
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
  // after_period : 1ʳᵉ échéance = emprunt + N mois ; from_borrow : dès l'emprunt
  let nextBoundary =
    accruesFrom === 'from_borrow'
      ? borrowDate
      : addMonths(borrowDate, periodMonths)
  /** Mois de la dernière période d'intérêts générée (pour annuler si remboursement total le même mois). */
  let lastAccrualYm: string | null = null
  const keptPayments: LoanPayment[] = []
  const periodInterest = periodInterestForPrincipal(originalAmount, rate)

  const accrueUntil = (untilDate: string) => {
    // Comparaison année-mois uniquement
    // Taux × capital emprunté, tous les N mois, tant que le capital n'est pas soldé.
    while (yearMonthLte(nextBoundary, untilDate)) {
      if (remaining > 0.009) {
        interestAccrued = round2(interestAccrued + periodInterest)
        lastAccrualYm = yearMonthKey(nextBoundary)
      }
      nextBoundary = addMonths(nextBoundary, periodMonths)
    }
  }

  /** Emprunt soldé le mois même où la période a été ouverte → pas d'intérêts pour ce mois. */
  const waiveInterestIfRepaidSameMonth = (paymentDate: string) => {
    if (remaining > 0.009) return
    if (!lastAccrualYm || lastAccrualYm !== yearMonthKey(paymentDate)) return
    const unpaid = round2(Math.max(0, interestAccrued - interestPaidTotal))
    const waive = round2(Math.min(periodInterest, unpaid))
    if (waive <= 0.009) return
    interestAccrued = round2(interestAccrued - waive)
    lastAccrualYm = null
  }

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
        waiveInterestIfRepaidSameMonth(p.date)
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
        waiveInterestIfRepaidSameMonth(p.date)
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
    periodMonths,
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

/** Recalcule tous les emprunts jusqu'à une date (cumul 5 % / N mois). */
export function accrueLoansToDate(
  loans: Loan[],
  asOfDate: string,
  rules?: LoanRuleOpts,
): Loan[] {
  return loans.map((l) =>
    rebuildLoanFromScratch(normalizeLoan(l), l.originalAmount, asOfDate, rules),
  )
}

/** Règles d'intérêts tirées des paramètres association. */
export function loanRulesFromSettings(
  settings?: AssociationSettings | null,
): LoanRuleOpts {
  const s = settings || DEFAULT_ASSOCIATION_SETTINGS
  return {
    interestRate: s.loanInterestRate,
    periodMonths: s.loanPeriodMonths,
    interestAccruesFrom: s.interestAccruesFrom,
  }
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
  rules?: LoanRuleOpts,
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
    return [
      ...loans,
      createLoan(memberId, session.id, amount, borrowDate, borrowDate, rules),
    ]
  }

  return loans.map((l) =>
    l.id === existing.id ? rebuildLoanFromScratch(l, amount, undefined, rules) : l,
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
 * Intérêts bruts générés par tous les emprunts de l'année
 * (5 % / 2 mois sur chaque prêt).
 */
export function annualLoanInterestGenerated(
  loans: Loan[],
  year: number,
): number {
  return round2(
    loans
      .filter((l) => String(l.borrowDate || '').startsWith(String(year)))
      .reduce((sum, l) => sum + Number(l.currentPeriodInterest || 0), 0),
  )
}

/** Somme des capitaux empruntés sur l'année (montant initial des prêts). */
export function annualBorrowedPrincipal(loans: Loan[], year: number): number {
  return round2(
    loans
      .filter((l) => String(l.borrowDate || '').startsWith(String(year)))
      .reduce((sum, l) => sum + Number(l.originalAmount || 0), 0),
  )
}

/**
 * Date d'arrêté pour le bilan d'une année = dernière séance de l'année,
 * sinon 31/12 de l'année.
 */
export function yearSettlementAsOfDate(
  sessions: MonthSession[],
  year: number,
): string {
  const yearSessions = sessions.filter((s) => s.year === year)
  if (yearSessions.length === 0) return `${year}-12-31`
  return latestSessionAsOfDate(yearSessions)
}

export type SavingsDeposit = {
  id: string
  memberId: string
  date: string
  amount: number
  remaining: number
}

export type LoanFundingShare = {
  loanId: string
  memberId: string
  amount: number
}

/** Dépôts d'épargne de l'année, ordonnés chronologiquement. */
export function listSavingsDeposits(
  sessions: MonthSession[],
  year: number,
): SavingsDeposit[] {
  const deposits: SavingsDeposit[] = []
  const yearSessions = [...sessions]
    .filter((s) => s.year === year)
    .sort(
      (a, b) =>
        a.month - b.month || a.day - b.day || a.id.localeCompare(b.id),
    )
  for (const session of yearSessions) {
    const date = sessionDateIso(session)
    for (const entry of session.entries) {
      const amount = round2(entry.epargne || 0)
      if (amount <= 0.009) continue
      deposits.push({
        id: `${session.id}:${entry.memberId}`,
        memberId: entry.memberId,
        date,
        amount,
        remaining: amount,
      })
    }
  }
  return deposits
}

/**
 * Matching dépôt → emprunt (FIFO) :
 * un dépôt ne finance que les emprunts du même mois ou après.
 * Le reste de l'emprunt (si épargne insuffisante) vient de la caisse
 * et ne génère pas d'intérêts pour les épargnants.
 */
export function allocateSavingsToLoans(
  deposits: SavingsDeposit[],
  loans: Loan[],
  year: number,
): LoanFundingShare[] {
  const pool = deposits.map((d) => ({ ...d }))
  const yearLoans = [...loans]
    .filter((l) => String(l.borrowDate || '').startsWith(String(year)))
    .sort(
      (a, b) =>
        yearMonthKey(a.borrowDate).localeCompare(yearMonthKey(b.borrowDate)) ||
        a.borrowDate.localeCompare(b.borrowDate) ||
        a.id.localeCompare(b.id),
    )

  const shares: LoanFundingShare[] = []
  for (const loan of yearLoans) {
    let need = round2(loan.originalAmount || 0)
    if (need <= 0.009) continue
    for (const deposit of pool) {
      if (need <= 0.009) break
      if (deposit.remaining <= 0.009) continue
      // Le dépôt doit être disponible au mois de l'emprunt
      if (yearMonthKey(deposit.date) > yearMonthKey(loan.borrowDate)) continue
      const used = round2(Math.min(need, deposit.remaining))
      if (used <= 0.009) continue
      shares.push({
        loanId: loan.id,
        memberId: deposit.memberId,
        amount: used,
      })
      deposit.remaining = round2(deposit.remaining - used)
      need = round2(need - used)
    }
  }

  // Fusionne les parts d'un même membre sur un même prêt
  const merged = new Map<string, LoanFundingShare>()
  for (const share of shares) {
    const key = `${share.loanId}::${share.memberId}`
    const prev = merged.get(key)
    if (prev) prev.amount = round2(prev.amount + share.amount)
    else merged.set(key, { ...share })
  }
  return [...merged.values()]
}

/**
 * Intérêts par épargnant (dépôts segmentés mois par mois) :
 * - chaque emprunt génère 5 % du montant emprunté tous les N mois
 *   dès le mois d'emprunt (tant que le capital n'est pas soldé) ;
 * - seuls les euros d'épargne déjà déposés à la date de l'emprunt
 *   et réellement affectés à ce prêt reçoivent ces intérêts ;
 * - un dépôt de juillet ne produit rien sur un emprunt de juin ;
 * - on ne calcule jamais 5 % sur le cumul annuel (ex. 6000 €) d'un coup.
 */
export function computeSaverInterestByMember(
  year: number,
  sessions: MonthSession[],
  loans: Loan[],
  asOfDate?: string,
  rules?: LoanRuleOpts,
): {
  asOf: string
  accruedLoans: Loan[]
  fundings: LoanFundingShare[]
  interestByMember: Map<string, number>
  totalInterestToSavers: number
  totalLoanInterest: number
  totalFundedBySavings: number
} {
  const asOf = asOfDate || yearSettlementAsOfDate(sessions, year)
  const accruedLoans = accrueLoansToDate(loans, asOf, rules)
  const deposits = listSavingsDeposits(sessions, year)
  const fundings = allocateSavingsToLoans(deposits, accruedLoans, year)
  const fundingsByLoan = new Map<string, LoanFundingShare[]>()
  for (const f of fundings) {
    const list = fundingsByLoan.get(f.loanId) ?? []
    list.push(f)
    fundingsByLoan.set(f.loanId, list)
  }

  const interestByMember = new Map<string, number>()
  let totalInterestToSavers = 0
  let totalLoanInterest = 0
  let totalFundedBySavings = 0

  for (const loan of accruedLoans) {
    if (!String(loan.borrowDate || '').startsWith(String(year))) continue
    const interest = round2(loan.currentPeriodInterest || 0)
    totalLoanInterest = round2(totalLoanInterest + interest)
    const original = round2(loan.originalAmount || 0)
    if (original <= 0.009 || interest <= 0.009) continue

    const shares = fundingsByLoan.get(loan.id) ?? []
    const funded = round2(shares.reduce((s, x) => s + x.amount, 0))
    totalFundedBySavings = round2(totalFundedBySavings + funded)
    if (funded <= 0.009) continue

    // Part d'intérêts = intérêts du prêt × (euros de ce dépôt déjà prêts / montant emprunté)
    for (const share of shares) {
      const part = round2(interest * (share.amount / original))
      if (part <= 0) continue
      interestByMember.set(
        share.memberId,
        round2((interestByMember.get(share.memberId) ?? 0) + part),
      )
      totalInterestToSavers = round2(totalInterestToSavers + part)
    }
  }

  return {
    asOf,
    accruedLoans,
    fundings,
    interestByMember,
    totalInterestToSavers,
    totalLoanInterest,
    totalFundedBySavings,
  }
}

/**
 * Pool d'intérêts réellement versé aux épargnants
 * (= intérêts des emprunts sur la part financée par l'épargne).
 */
export function annualInterestPool(
  loans: Loan[],
  year: number,
  sessions?: MonthSession[],
  rules?: LoanRuleOpts,
): number {
  if (!sessions) return annualLoanInterestGenerated(loans, year)
  return computeSaverInterestByMember(year, sessions, loans, undefined, rules)
    .totalInterestToSavers
}

/** @deprecated alias — préférer annualLoanInterestGenerated */
export function annualInterestPoolRaw(loans: Loan[], year: number): number {
  return annualLoanInterestGenerated(loans, year)
}

export function computeYearEndSettlement(
  year: number,
  members: Member[],
  sessions: MonthSession[],
  loans: Loan[],
  existing?: YearEndSettlement,
  rules?: LoanRuleOpts,
): YearEndSettlement {
  const savings = annualSavingsByMember(sessions, year)
  const totalEpargne = round2(
    members.reduce((sum, m) => sum + (savings.get(m.id) ?? 0), 0),
  )
  const { interestByMember, totalInterestToSavers } = computeSaverInterestByMember(
    year,
    sessions,
    loans,
    undefined,
    rules,
  )

  const lines: YearEndLine[] = members.map((m) => {
    const epargneVersee = round2(savings.get(m.id) ?? 0)
    const interetEngendre =
      epargneVersee > 0.009 ? round2(interestByMember.get(m.id) ?? 0) : 0
    return {
      memberId: m.id,
      epargneVersee,
      interetEngendre,
      total: round2(epargneVersee + interetEngendre),
    }
  })

  // Ajuste les centimes d'arrondi sur le plus gros épargnant bénéficiaire
  const allocatedInterets = round2(lines.reduce((s, l) => s + l.interetEngendre, 0))
  const remainder = round2(totalInterestToSavers - allocatedInterets)
  const savers = lines.filter((l) => l.interetEngendre > 0.009)
  if (remainder !== 0 && savers.length > 0) {
    const target = [...savers].sort((a, b) => b.interetEngendre - a.interetEngendre)[0]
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

export function formatMoney(value: number, currency = 'EUR'): string {
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currency || 'EUR',
      minimumFractionDigits: 2,
    }).format(value)
  } catch {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
    }).format(value)
  }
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
