import type {
  AssociationSettings,
  Loan,
  Member,
  MonthSession,
} from '../types'
import { DEFAULT_ASSOCIATION_SETTINGS, MONTHS_FR } from '../types'
import {
  computeSaverInterestByMember,
  loanRulesFromSettings,
  round2,
  yearMonthKey,
} from './finance'
import { displayName } from './members'

export interface SaverDepositLine {
  date: string
  label: string
  amount: number
}

export interface SaverFundingLine {
  borrowDate: string
  borrowLabel: string
  borrowerId: string
  borrowerName: string
  loanAmount: number
  fundedAmount: number
  loanInterest: number
  shareInterest: number
}

export interface SaverInterestDetail {
  memberId: string
  memberName: string
  epargneVersee: number
  fundedAmount: number
  interetEngendre: number
  totalARecevoir: number
  deposits: SaverDepositLine[]
  fundings: SaverFundingLine[]
}

function sessionLabel(year: number, month: number, day: number): string {
  return `${day} ${MONTHS_FR[month - 1]} ${year}`
}

function parseIsoLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return sessionLabel(y, m, d)
}

/** Dépôts d'épargne mois par mois pour un membre. */
export function listMemberSavingsDeposits(
  sessions: MonthSession[],
  year: number,
  memberId: string,
): SaverDepositLine[] {
  return [...sessions]
    .filter((s) => s.year === year)
    .sort((a, b) => a.month - b.month || a.day - b.day)
    .map((s) => {
      const entry = s.entries.find((e) => e.memberId === memberId)
      const amount = round2(entry?.epargne || 0)
      return {
        date: `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`,
        label: sessionLabel(s.year, s.month, s.day),
        amount,
      }
    })
    .filter((d) => d.amount > 0.009)
}

/**
 * Détail intérêts épargne : dépôts segmentés + parts réellement prêtées.
 */
export function computeSaverInterestDetails(
  year: number,
  members: Member[],
  sessions: MonthSession[],
  loans: Loan[],
  settings: AssociationSettings = DEFAULT_ASSOCIATION_SETTINGS,
  asOfDate?: string,
): {
  asOf: string
  totalLoanInterest: number
  totalInterestToSavers: number
  totalFundedBySavings: number
  details: SaverInterestDetail[]
} {
  const rules = loanRulesFromSettings(settings)
  const result = computeSaverInterestByMember(
    year,
    sessions,
    loans,
    asOfDate,
    rules,
  )
  const byId = new Map(members.map((m) => [m.id, m]))

  const details: SaverInterestDetail[] = members
    .map((member) => {
      const deposits = listMemberSavingsDeposits(sessions, year, member.id)
      const epargneVersee = round2(
        deposits.reduce((s, d) => s + d.amount, 0),
      )
      const myFundings = result.fundings.filter((f) => f.memberId === member.id)
      const fundedAmount = round2(
        myFundings.reduce((s, f) => s + f.amount, 0),
      )
      const interetEngendre = round2(
        result.interestByMember.get(member.id) ?? 0,
      )
      const fundings: SaverFundingLine[] = myFundings
        .map((f) => {
          const loan = result.accruedLoans.find((l) => l.id === f.loanId)
          if (!loan) return null
          const borrower = byId.get(loan.memberId)
          const loanInterest = round2(loan.currentPeriodInterest || 0)
          const original = round2(loan.originalAmount || 0)
          const shareInterest =
            original > 0.009
              ? round2(loanInterest * (f.amount / original))
              : 0
          return {
            borrowDate: loan.borrowDate,
            borrowLabel: parseIsoLabel(loan.borrowDate),
            borrowerId: loan.memberId,
            borrowerName: borrower
              ? displayName(borrower)
              : loan.memberId,
            loanAmount: original,
            fundedAmount: round2(f.amount),
            loanInterest,
            shareInterest,
          }
        })
        .filter((x): x is SaverFundingLine => Boolean(x))
        .sort(
          (a, b) =>
            yearMonthKey(a.borrowDate).localeCompare(yearMonthKey(b.borrowDate)) ||
            a.borrowDate.localeCompare(b.borrowDate),
        )

      return {
        memberId: member.id,
        memberName: displayName(member),
        epargneVersee,
        fundedAmount,
        interetEngendre,
        totalARecevoir: round2(epargneVersee + interetEngendre),
        deposits,
        fundings,
      }
    })
    .filter((d) => d.epargneVersee > 0.009 || d.interetEngendre > 0.009)
    .sort((a, b) => b.interetEngendre - a.interetEngendre)

  return {
    asOf: result.asOf,
    totalLoanInterest: result.totalLoanInterest,
    totalInterestToSavers: result.totalInterestToSavers,
    totalFundedBySavings: result.totalFundedBySavings,
    details,
  }
}
