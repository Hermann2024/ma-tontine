import { MONTHS_FR, type Member, type MonthSession } from '../types'
import {
  beneficiaryAmount,
  isSessionBeneficiary,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import { round2 } from './finance'
import { displayName } from './members'

export interface ScheduleMonthLine {
  month: number
  label: string
  /** Mensualité prévue en début de mois (reste ÷ mois restants) */
  expected: number
  /** Cotisations réellement versées ce mois-là */
  paid: number
  /** Écart (payé − prévu) */
  variance: number
  /** Reste à cotiser après ce mois */
  remainingAfter: number
}

export interface PotSchedule {
  memberId: string
  memberName: string
  potSessionId: string
  year: number
  potMonth: number
  potDay: number
  potLabel: string
  potAmount: number
  previousCotisations: number
  /** Pot − cotisations déjà versées avant la prise du pot */
  initialRemaining: number
  paidSincePot: number
  remainingToPay: number
  /** Prochaine mensualité suggérée (ajustée) */
  nextInstallment: number
  remainingMonths: number
  months: ScheduleMonthLine[]
  status: 'en_cours' | 'solde' | 'en_attente'
}

function sessionOrder(a: MonthSession, b: MonthSession): number {
  return a.year - b.year || a.month - b.month || a.day - b.day || a.id.localeCompare(b.id)
}

function memberCotisation(session: MonthSession, memberId: string): number {
  return session.entries.find((e) => e.memberId === memberId)?.cotisation ?? 0
}

function cotisationsBefore(
  sessions: MonthSession[],
  potSession: MonthSession,
  memberId: string,
): number {
  return round2(
    sessions
      .filter((s) => s.year === potSession.year && sessionOrder(s, potSession) < 0)
      .reduce((sum, s) => sum + memberCotisation(s, memberId), 0),
  )
}

function cotisationsInMonth(
  sessions: MonthSession[],
  year: number,
  month: number,
  memberId: string,
): number {
  return round2(
    sessions
      .filter((s) => s.year === year && s.month === month)
      .reduce((sum, s) => sum + memberCotisation(s, memberId), 0),
  )
}

/**
 * Échéancier d'un bénéficiaire :
 * dette initiale = pot − cotisations déjà versées avant la prise.
 * Chaque mois suivant : prévu = reste / mois restants dans l'année,
 * puis le reste est réduit des cotisations réelles (200, 500, …).
 */
export function computePotSchedule(
  potSession: MonthSession,
  sessions: MonthSession[],
  member: Member,
  asOfMonth = potSession.month,
): PotSchedule | null {
  if (!isSessionBeneficiary(potSession, member.id)) {
    return null
  }

  const year = potSession.year
  const potAmount = round2(beneficiaryAmount(potSession, member.id))
  const previousCotisations = cotisationsBefore(sessions, potSession, member.id)
  const initialRemaining = round2(Math.max(0, potAmount - previousCotisations))

  let debt = initialRemaining
  const months: ScheduleMonthLine[] = []
  let paidSincePot = 0

  for (let month = potSession.month + 1; month <= 12; month++) {
    const monthsLeft = 12 - month + 1
    const expected = monthsLeft > 0 ? round2(debt / monthsLeft) : 0
    const paid = cotisationsInMonth(sessions, year, month, member.id)
    paidSincePot = round2(paidSincePot + paid)
    debt = round2(Math.max(0, debt - paid))

    months.push({
      month,
      label: MONTHS_FR[month - 1],
      expected,
      paid,
      variance: round2(paid - expected),
      remainingAfter: debt,
    })
  }

  const remainingToPay = debt

  // Mois encore ouverts pour l'ajustement (à partir du mois de consultation)
  const startOpen = Math.max(asOfMonth, potSession.month + 1)
  const remainingMonths = Math.max(0, 12 - startOpen + 1)
  const nextInstallment =
    remainingToPay <= 0
      ? 0
      : remainingMonths > 0
        ? round2(remainingToPay / remainingMonths)
        : remainingToPay

  let status: PotSchedule['status'] = 'en_cours'
  if (potAmount <= 0) status = 'en_attente'
  else if (remainingToPay <= 0 && initialRemaining > 0) status = 'solde'
  else if (remainingToPay <= 0 && initialRemaining <= 0) status = 'solde'
  else status = 'en_cours'

  return {
    memberId: member.id,
    memberName: displayName(member),
    potSessionId: potSession.id,
    year,
    potMonth: potSession.month,
    potDay: potSession.day,
    potLabel: `${potSession.day} ${MONTHS_FR[potSession.month - 1]} ${year}`,
    potAmount,
    previousCotisations,
    initialRemaining,
    paidSincePot,
    remainingToPay,
    nextInstallment,
    remainingMonths,
    months,
    status,
  }
}

export function computeYearPotSchedules(
  sessions: MonthSession[],
  members: Member[],
  year: number,
  asOfMonth = 1,
): PotSchedule[] {
  const yearSessions = [...sessions.filter((s) => s.year === year)].sort(sessionOrder)
  const memberMap = new Map(members.map((m) => [m.id, m]))
  const schedules: PotSchedule[] = []

  for (const session of yearSessions) {
    for (const share of normalizeSessionBeneficiaries(session)) {
      const member = memberMap.get(share.memberId)
      if (!member) continue
      const schedule = computePotSchedule(session, sessions, member, asOfMonth)
      if (schedule) schedules.push(schedule)
    }
  }

  return schedules
}
