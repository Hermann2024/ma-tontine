import {
  MONTHS_FR,
  DEFAULT_ASSOCIATION_SETTINGS,
  type AssociationSettings,
  type Loan,
  type Member,
  type MonthSession,
} from '../types'
import {
  beneficiaryAmount,
  isSessionBeneficiary,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import {
  computeYearEndSettlement,
  interestRemainingOnPeriod,
  outstandingLoans,
  round2,
} from './finance'
import { displayName } from './members'

export interface ScheduleMonthLine {
  month: number
  label: string
  /** Mensualité prévue en début de mois (reste ÷ mois restants) */
  expected: number
  /** Cotisations réellement affectées à cet échéancier ce mois-là */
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
  potDayCotisation: number
  /** Pot − cotisations déjà versées (avant + jour du pot) */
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
  return (
    a.year - b.year ||
    a.month - b.month ||
    a.day - b.day ||
    a.id.localeCompare(b.id)
  )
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
      .filter(
        (s) => s.year === potSession.year && sessionOrder(s, potSession) < 0,
      )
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
 * Échéancier d'un bénéficiaire.
 * Dette = pot reçu − cotisations avant le pot − cotisation du jour du pot.
 * Puis chaque mois suivant : prévu = reste / mois restants jusqu'à fin d'année,
 * ajusté selon les versements réels (waterfall multi-pots géré en amont).
 */
export function computePotSchedule(
  potSession: MonthSession,
  sessions: MonthSession[],
  member: Member,
  asOfMonth = potSession.month,
  /** Cotisations déjà consommées par d'autres pots plus anciens (par mois) */
  reservedByMonth?: Map<number, number>,
): PotSchedule | null {
  if (!isSessionBeneficiary(potSession, member.id)) {
    return null
  }

  const year = potSession.year
  const potAmount = round2(beneficiaryAmount(potSession, member.id))
  const previousCotisations = cotisationsBefore(sessions, potSession, member.id)

  // Cotisation du jour du pot : ne pas double-compter si un pot plus ancien
  // a déjà consommé une partie (ex. Valérie août puis septembre).
  const potDayGross = round2(memberCotisation(potSession, member.id))
  const potDayAlreadyReserved = reservedByMonth?.get(potSession.month) ?? 0
  const potDayCotisation = round2(
    Math.max(0, potDayGross - potDayAlreadyReserved),
  )
  if (reservedByMonth && potDayCotisation > 0.009) {
    reservedByMonth.set(
      potSession.month,
      round2(potDayAlreadyReserved + potDayCotisation),
    )
  }

  const initialRemaining = round2(
    Math.max(0, potAmount - previousCotisations - potDayCotisation),
  )

  let debt = initialRemaining
  const months: ScheduleMonthLine[] = []
  let paidSincePot = 0

  for (let month = potSession.month + 1; month <= 12; month++) {
    const monthsLeft = 12 - month + 1
    const expected = monthsLeft > 0 ? round2(debt / monthsLeft) : 0
    const grossPaid = cotisationsInMonth(sessions, year, month, member.id)
    const reserved = reservedByMonth?.get(month) ?? 0
    const available = round2(Math.max(0, grossPaid - reserved))
    const paid = round2(Math.min(available, debt))
    if (reservedByMonth) {
      reservedByMonth.set(month, round2(reserved + paid))
    }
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
  // Mois restants = mois APRÈS la séance courante (ex. en nov. → 1 = décembre).
  // Un membre peut prendre le pot 2 mois de suite ; chaque pot a son échéancier.
  let remainingMonths = 0
  let nextInstallment = 0
  if (remainingToPay > 0.009) {
    const firstOpenMonth = Math.max(asOfMonth + 1, potSession.month + 1)
    remainingMonths = Math.max(0, 12 - firstOpenMonth + 1)
    nextInstallment =
      remainingMonths > 0
        ? round2(remainingToPay / remainingMonths)
        : remainingToPay
  }

  let status: PotSchedule['status'] = 'en_cours'
  if (potAmount <= 0) status = 'en_attente'
  else if (remainingToPay <= 0.009) status = 'solde'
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
    potDayCotisation,
    initialRemaining,
    paidSincePot,
    remainingToPay,
    nextInstallment,
    remainingMonths,
    months,
    status,
  }
}

/**
 * Échéanciers d'un membre avec crédit de cotisations reporté d'un pot à l'autre.
 * Ex. Valérie : 6 000 (août) + 6 000 (sept.) − 11 000 cotisés → 1 000 restants.
 */
function computeMemberPotSchedulesWithCredit(
  pots: { session: MonthSession; member: Member }[],
  sessions: MonthSession[],
  year: number,
  asOfMonth: number,
): PotSchedule[] {
  if (pots.length === 0) return []
  pots = [...pots].sort((a, b) => sessionOrder(a.session, b.session))
  const member = pots[0].member
  const schedules: PotSchedule[] = []

  let unusedCredit = 0
  let lastConsumedMonth = 0

  for (let i = 0; i < pots.length; i++) {
    const potSession = pots[i].session
    const potAmount = round2(beneficiaryAmount(potSession, member.id))
    if (potAmount <= 0.009) continue

    const nextPotMonth = pots[i + 1]?.session.month ?? 13

    // Cotisations depuis le mois suivant le précédent pot jusqu'au mois du pot
    let incoming = unusedCredit
    for (let m = lastConsumedMonth + 1; m <= potSession.month; m++) {
      incoming = round2(incoming + cotisationsInMonth(sessions, year, m, member.id))
    }
    lastConsumedMonth = potSession.month

    const coveredAtPot = round2(Math.min(incoming, potAmount))
    unusedCredit = round2(incoming - coveredAtPot)
    let debt = round2(Math.max(0, potAmount - coveredAtPot))

    const previousCotisations = round2(
      Math.max(0, coveredAtPot - memberCotisation(potSession, member.id)),
    )
    const potDayCotisation = round2(
      Math.min(memberCotisation(potSession, member.id), coveredAtPot),
    )
    const initialRemaining = debt

    const months: ScheduleMonthLine[] = []
    let paidSincePot = 0
    const endMonth = Math.min(12, nextPotMonth - 1)

    for (let month = potSession.month + 1; month <= endMonth; month++) {
      const monthsLeftInSegment = endMonth - month + 1
      const openMonthsToYearEnd = Math.max(0, 12 - month + 1)
      const expected =
        openMonthsToYearEnd > 0 ? round2(debt / openMonthsToYearEnd) : 0
      const grossPaid = cotisationsInMonth(sessions, year, month, member.id)
      // D'abord solder la dette de ce pot, le surplus devient crédit pour le suivant
      const paidToDebt = round2(Math.min(grossPaid, debt))
      const surplus = round2(grossPaid - paidToDebt)
      unusedCredit = round2(unusedCredit + surplus)
      paidSincePot = round2(paidSincePot + paidToDebt)
      debt = round2(Math.max(0, debt - paidToDebt))
      lastConsumedMonth = month

      months.push({
        month,
        label: MONTHS_FR[month - 1],
        expected,
        paid: paidToDebt,
        variance: round2(paidToDebt - expected),
        remainingAfter: debt,
      })
      void monthsLeftInSegment
    }

    // Mois après le dernier pot : continuer jusqu'à décembre sur le dernier échéancier
    if (i === pots.length - 1) {
      for (let month = Math.max(potSession.month + 1, endMonth + 1); month <= 12; month++) {
        if (months.some((l) => l.month === month)) continue
        const openMonthsToYearEnd = Math.max(0, 12 - month + 1)
        const expected =
          openMonthsToYearEnd > 0 ? round2(debt / openMonthsToYearEnd) : 0
        const grossPaid = cotisationsInMonth(sessions, year, month, member.id)
        const paidToDebt = round2(Math.min(grossPaid, debt))
        unusedCredit = round2(unusedCredit + Math.max(0, grossPaid - paidToDebt))
        paidSincePot = round2(paidSincePot + paidToDebt)
        debt = round2(Math.max(0, debt - paidToDebt))
        lastConsumedMonth = month
        months.push({
          month,
          label: MONTHS_FR[month - 1],
          expected,
          paid: paidToDebt,
          variance: round2(paidToDebt - expected),
          remainingAfter: debt,
        })
      }
    }

    const remainingToPay = debt
    let remainingMonths = 0
    let nextInstallment = 0
    if (remainingToPay > 0.009) {
      const firstOpenMonth = Math.max(asOfMonth + 1, potSession.month + 1)
      remainingMonths = Math.max(0, 12 - firstOpenMonth + 1)
      nextInstallment =
        remainingMonths > 0
          ? round2(remainingToPay / remainingMonths)
          : remainingToPay
    }

    let status: PotSchedule['status'] = 'en_cours'
    if (potAmount <= 0) status = 'en_attente'
    else if (remainingToPay <= 0.009) status = 'solde'
    else status = 'en_cours'

    schedules.push({
      memberId: member.id,
      memberName: displayName(member),
      potSessionId: potSession.id,
      year,
      potMonth: potSession.month,
      potDay: potSession.day,
      potLabel: `${potSession.day} ${MONTHS_FR[potSession.month - 1]} ${year}`,
      potAmount,
      previousCotisations,
      potDayCotisation,
      initialRemaining,
      paidSincePot,
      remainingToPay,
      nextInstallment,
      remainingMonths,
      months,
      status,
    })
  }

  return schedules
}

/**
 * Tous les échéanciers de l'année, avec crédit de cotisations reporté
 * entre pots successifs du même membre.
 */
export function computeYearPotSchedules(
  sessions: MonthSession[],
  members: Member[],
  year: number,
  asOfMonth = 12,
): PotSchedule[] {
  const yearSessions = [...sessions.filter((s) => s.year === year)].sort(
    sessionOrder,
  )
  const memberMap = new Map(members.map((m) => [m.id, m]))

  const potsByMember = new Map<
    string,
    { session: MonthSession; member: Member }[]
  >()

  for (const session of yearSessions) {
    for (const share of normalizeSessionBeneficiaries(session)) {
      const member = memberMap.get(share.memberId)
      if (!member || (share.amount || 0) <= 0) continue
      const list = potsByMember.get(member.id) ?? []
      list.push({ session, member })
      potsByMember.set(member.id, list)
    }
  }

  const schedules: PotSchedule[] = []
  for (const [, pots] of potsByMember) {
    schedules.push(
      ...computeMemberPotSchedulesWithCredit(pots, sessions, year, asOfMonth),
    )
  }

  return schedules.sort(
    (a, b) =>
      a.potMonth - b.potMonth ||
      a.potDay - b.potDay ||
      a.memberName.localeCompare(b.memberName),
  )
}

/** Mensualité suggérée totale pour un membre (tous pots ouverts) */
export function suggestedCotisationForMember(
  sessions: MonthSession[],
  members: Member[],
  year: number,
  asOfMonth: number,
  memberId: string,
): number {
  return round2(
    computeYearPotSchedules(sessions, members, year, asOfMonth)
      .filter((s) => s.memberId === memberId && s.status === 'en_cours')
      .reduce((sum, s) => sum + s.nextInstallment, 0),
  )
}

/** Cotisations d'un membre de janvier jusqu'au mois de référence (inclus). */
export function cotisationsThroughMonth(
  sessions: MonthSession[],
  year: number,
  throughMonth: number,
  memberId: string,
): number {
  return round2(
    sessions
      .filter(
        (s) =>
          s.year === year && s.month >= 1 && s.month <= throughMonth,
      )
      .reduce((sum, s) => sum + memberCotisation(s, memberId), 0),
  )
}

/**
 * Récapitulatif consolidé par membre :
 * - pots multi-mois fusionnés (ex. Valérie août + septembre → 1 fiche)
 * - cotisations déjà versées jan → mois courant
 * - emprunts / intérêts / total à ramener
 */
export interface MemberPotRecap {
  memberId: string
  memberName: string
  year: number
  asOfMonth: number
  /** Échéanciers individuels (détail mois par mois si besoin) */
  schedules: PotSchedule[]
  potsCount: number
  /** Pot cumulé reçu (somme des mois) */
  potAmountTotal: number
  /** Ex. « août + septembre » */
  potMonthsLabel: string
  potLabels: string[]
  /** Cotisations jan → mois de référence (ex. novembre) */
  cotisationsJanToAsOf: number
  remainingToPay: number
  nextInstallment: number
  remainingMonths: number
  status: PotSchedule['status'] | 'sans_pot'
  /** Capital d'emprunts encore dû */
  empruntTotal: number
  /** Intérêts d'emprunt générés (cumul) */
  interetsGeneres: number
  /** Intérêts dus + capital à rembourser */
  interetsPlusRemboursement: number
  /** Intérêts encore dus (non versés) */
  interetsDus: number
  /** Cotisation à ramener = reste échéancier + emprunt + intérêts dus */
  aRamenerCotisation: number
  aRamenerEmprunt: number
  aRamenerInterets: number
  /** Reste projet (cible annuelle − déjà versé) */
  aRamenerProjet: number
  aRamenerTotal: number
  /** Cible projet annuelle (60 €) */
  projetCible: number
  /** Projet déjà versé jan → mois de référence */
  projetVerse: number
  /** Projet restant à donner */
  projetReste: number
  /** Capital épargne versé sur l'année */
  epargneCapital: number
  /**
   * Intérêts d'épargne : 5 % / N mois sur la part du dépôt déjà versée
   * et effectivement prêtée (matching chronologique dépôt → emprunt).
   */
  epargneInterets: number
  /** Capital épargne + intérêts à recevoir */
  epargneTotalARecevoir: number
  /** Part de l'épargne dans le total des épargnants (0–100) */
  epargnePartPct: number
  /** Dépôts d'épargne mois par mois (pour le suivi) */
  epargneDepots: { month: number; label: string; amount: number }[]
  /** Mouvements emprunt / remboursement / intérêts, mois par mois */
  loanEvents: MemberLoanEvent[]
}

/** Ligne de détail emprunt pour transparence (mois + type + montant). */
export interface MemberLoanEvent {
  month: number
  day: number
  /** Ex. « 15 Avril » */
  label: string
  kind: 'emprunt' | 'remboursement' | 'interets'
  kindLabel: string
  amount: number
}

function loanFiguresForMember(loans: Loan[], memberId: string) {
  const memberLoans = loans.filter((l) => l.memberId === memberId)
  const actifs = outstandingLoans(memberLoans)
  const empruntTotal = round2(
    actifs.reduce((s, l) => s + l.remainingPrincipal, 0),
  )
  // Tous les intérêts générés (5 % / 2 mois sur la somme empruntée), y compris prêts soldés
  const interetsGeneres = round2(
    memberLoans.reduce((s, l) => s + (l.currentPeriodInterest ?? 0), 0),
  )
  const interetsDus = round2(
    memberLoans.reduce((s, l) => s + interestRemainingOnPeriod(l), 0),
  )
  const interetsPlusRemboursement = round2(empruntTotal + interetsDus)
  return {
    empruntTotal,
    interetsGeneres,
    interetsDus,
    interetsPlusRemboursement,
  }
}

/**
 * Historique lisible des mouvements d'emprunt d'un membre sur l'année :
 * mois d'emprunt, mois de remboursement capital, mois de paiement des intérêts.
 */
export function memberLoanEventsForYear(
  sessions: MonthSession[],
  year: number,
  memberId: string,
): MemberLoanEvent[] {
  const events: MemberLoanEvent[] = []
  const yearSessions = [...sessions.filter((s) => s.year === year)].sort(
    sessionOrder,
  )

  for (const session of yearSessions) {
    const entry = session.entries.find((e) => e.memberId === memberId)
    if (!entry) continue
    const label = `${session.day} ${MONTHS_FR[session.month - 1]}`

    if ((entry.emprunt || 0) > 0.009) {
      events.push({
        month: session.month,
        day: session.day,
        label,
        kind: 'emprunt',
        kindLabel: 'Emprunt',
        amount: round2(entry.emprunt),
      })
    }
    if ((entry.remboursement || 0) > 0.009) {
      events.push({
        month: session.month,
        day: session.day,
        label,
        kind: 'remboursement',
        kindLabel: 'Remboursement capital',
        amount: round2(entry.remboursement),
      })
    }
    if ((entry.remboursementInteret || 0) > 0.009) {
      events.push({
        month: session.month,
        day: session.day,
        label,
        kind: 'interets',
        kindLabel: 'Intérêts payés',
        amount: round2(entry.remboursementInteret),
      })
    }
  }

  return events
}

export function computeMemberPotRecaps(
  sessions: MonthSession[],
  members: Member[],
  year: number,
  asOfMonth: number,
  loans: Loan[],
  settings: AssociationSettings = DEFAULT_ASSOCIATION_SETTINGS,
): MemberPotRecap[] {
  const yearMonths = Math.max(1, settings.sessionsPerYear || 12)
  const projetAnnuel = settings.enableProjet ? settings.projetAnnuel : 0
  const schedules = computeYearPotSchedules(
    sessions,
    members,
    year,
    asOfMonth,
  )
  const byMember = new Map<string, PotSchedule[]>()
  for (const s of schedules) {
    const list = byMember.get(s.memberId) ?? []
    list.push(s)
    byMember.set(s.memberId, list)
  }

  // Pool = intérêts emprunts (5 % / N mois dès emprunt) → parts des dépôts
  // réellement prêtés (dépôts segmentés mois par mois, pas le cumul annuel).
  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    undefined,
    {
      interestRate: settings.loanInterestRate,
      periodMonths: settings.loanPeriodMonths,
      interestAccruesFrom: settings.interestAccruesFrom,
    },
  )
  const epargneByMember = new Map(
    settlement.lines.map((l) => [l.memberId, l]),
  )
  const totalEpargne = settlement.totalEpargne

  return members
    .map((member) => {
      const memberSchedules = (byMember.get(member.id) ?? []).sort(
        (a, b) => a.potMonth - b.potMonth || a.potDay - b.potDay,
      )
      const potsCount = memberSchedules.length
      const potAmountTotal = round2(
        memberSchedules.reduce((sum, s) => sum + s.potAmount, 0),
      )
      const potLabels = memberSchedules.map((s) => s.potLabel)
      const potMonthsLabel =
        memberSchedules.length === 0
          ? '—'
          : memberSchedules
              .map((s) => MONTHS_FR[s.potMonth - 1])
              .join(' + ')
      const cotisationsJanToAsOf = cotisationsThroughMonth(
        sessions,
        year,
        asOfMonth,
        member.id,
      )
      // Règle métier : reste = pots cumulés − cotisations jan → mois courant
      // (ex. Valérie 12 000 − 11 000 = 1 000 sur 1 mois)
      const remainingToPay = round2(
        Math.max(0, potAmountTotal - cotisationsJanToAsOf),
      )
      const remainingMonths =
        remainingToPay > 0.009 ? Math.max(0, yearMonths - asOfMonth) : 0
      const nextInstallment =
        remainingMonths > 0
          ? round2(remainingToPay / remainingMonths)
          : remainingToPay > 0.009
            ? remainingToPay
            : 0

      let status: MemberPotRecap['status'] = 'sans_pot'
      if (potsCount > 0) {
        if (remainingToPay <= 0.009) status = 'solde'
        else if (potAmountTotal <= 0) status = 'en_attente'
        else status = 'en_cours'
      }

      const loanFigs = loanFiguresForMember(loans, member.id)
      const projetCible = projetAnnuel
      const projetVerse = round2(
        sessions
          .filter(
            (s) =>
              s.year === year && s.month >= 1 && s.month <= asOfMonth,
          )
          .reduce((sum, s) => {
            const entry = s.entries.find((e) => e.memberId === member.id)
            return sum + (entry?.projet || 0)
          }, 0),
      )
      const projetReste = round2(Math.max(0, projetCible - projetVerse))

      const aRamenerCotisation = remainingToPay
      const aRamenerEmprunt = loanFigs.empruntTotal
      const aRamenerInterets = loanFigs.interetsDus
      // Projet suivi à part — non inclus dans le décompte « à ramener »
      const aRamenerProjet = projetReste
      const aRamenerTotal = round2(
        aRamenerCotisation + aRamenerEmprunt + aRamenerInterets,
      )
      const loanEvents = memberLoanEventsForYear(sessions, year, member.id)

      const epargneLine = epargneByMember.get(member.id)
      const epargneCapital = round2(epargneLine?.epargneVersee ?? 0)
      const epargneInterets = round2(epargneLine?.interetEngendre ?? 0)
      const epargneTotalARecevoir = round2(epargneLine?.total ?? 0)
      const epargnePartPct =
        totalEpargne > 0.009 && epargneCapital > 0.009
          ? round2((epargneCapital / totalEpargne) * 100)
          : 0
      const epargneDepots = sessions
        .filter((s) => s.year === year)
        .sort((a, b) => a.month - b.month || a.day - b.day)
        .map((s) => {
          const amount = round2(
            s.entries.find((e) => e.memberId === member.id)?.epargne || 0,
          )
          return {
            month: s.month,
            label: MONTHS_FR[s.month - 1] ?? String(s.month),
            amount,
          }
        })
        .filter((d) => d.amount > 0.009)

      return {
        memberId: member.id,
        memberName: displayName(member),
        year,
        asOfMonth,
        schedules: memberSchedules,
        potsCount,
        potAmountTotal,
        potMonthsLabel,
        potLabels,
        cotisationsJanToAsOf,
        remainingToPay,
        nextInstallment,
        remainingMonths,
        status,
        empruntTotal: loanFigs.empruntTotal,
        interetsGeneres: loanFigs.interetsGeneres,
        interetsPlusRemboursement: loanFigs.interetsPlusRemboursement,
        interetsDus: loanFigs.interetsDus,
        aRamenerCotisation,
        aRamenerEmprunt,
        aRamenerInterets,
        aRamenerProjet,
        aRamenerTotal,
        projetCible,
        projetVerse,
        projetReste,
        epargneCapital,
        epargneInterets,
        epargneTotalARecevoir,
        epargnePartPct,
        epargneDepots,
        loanEvents,
      }
    })
    .sort((a, b) => {
      // Bénéficiaires d'abord, puis alphabétique
      if (a.potsCount > 0 && b.potsCount === 0) return -1
      if (a.potsCount === 0 && b.potsCount > 0) return 1
      const aMonth = a.schedules[0]?.potMonth ?? 99
      const bMonth = b.schedules[0]?.potMonth ?? 99
      return aMonth - bMonth || a.memberName.localeCompare(b.memberName)
    })
}
