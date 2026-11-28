import {
  MONTHS_FR,
  type AssociationSettings,
  type InternalMessage,
  type Member,
  type MonthSession,
} from '../types'
import { formatMoney, round2 } from './finance'
import { displayName } from './members'
import {
  computeMemberMonthSituations,
  type MemberMonthSituation,
} from './memberSituation'
import { uid } from './storage'
import type { AidEvent, Loan } from '../types'

export type BringLine = { label: string; amount: number }

/** Détail de ce que le membre doit apporter à la réunion. */
export function buildBringList(
  sit: MemberMonthSituation,
  settings: AssociationSettings,
): BringLine[] {
  const lines: BringLine[] = []
  const cotisation =
    sit.cotisationSuggeree > 0.009 ? sit.cotisationSuggeree : sit.cotisation
  if (cotisation > 0.009) {
    lines.push({
      label:
        sit.cotisationSuggeree > 0.009
          ? 'Cotisation suggérée (échéancier)'
          : 'Cotisation',
      amount: cotisation,
    })
  }
  if (settings.enableRepas && (sit.repas > 0.009 || settings.defaultRepas > 0)) {
    lines.push({
      label: 'Repas',
      amount: sit.repas > 0.009 ? sit.repas : settings.defaultRepas,
    })
  }
  if (settings.enableProjet && sit.projet > 0.009) {
    lines.push({ label: 'Projet', amount: sit.projet })
  }
  if (settings.enableFondDeCaisse) {
    const fond =
      sit.fondDeCaisse > 0.009
        ? sit.fondDeCaisse
        : settings.defaultFondDeCaisse
    if (fond > 0.009) {
      lines.push({ label: 'Fond de caisse', amount: fond })
    }
  }
  if (settings.enableEpargne) {
    const epargne =
      sit.epargne > 0.009 ? sit.epargne : settings.defaultEpargne
    if (epargne > 0.009) {
      lines.push({ label: 'Épargne', amount: epargne })
    }
  }
  if (settings.enableEmprunts) {
    if (sit.remboursement > 0.009) {
      lines.push({ label: 'Remboursement capital', amount: sit.remboursement })
    }
    if (sit.remboursementInteret > 0.009) {
      lines.push({
        label: 'Remboursement intérêts',
        amount: sit.remboursementInteret,
      })
    } else if (sit.interetsEmpruntDus > 0.009) {
      lines.push({
        label: 'Intérêts d’emprunt dus',
        amount: sit.interetsEmpruntDus,
      })
    }
    if (sit.capitalEmpruntDu > 0.009 && sit.remboursement <= 0.009) {
      lines.push({
        label: 'Capital emprunt encore dû (info)',
        amount: sit.capitalEmpruntDu,
      })
    }
  }
  if (settings.enableFondAide && sit.fondAideARecompleter > 0.009) {
    lines.push({
      label: 'Recompléter fond d’aide',
      amount: sit.fondAideARecompleter,
    })
  }
  if (sit.mensualiteAjustee > 0.009 && sit.cotisationSuggeree <= 0.009) {
    lines.push({
      label: 'Mensualité échéancier',
      amount: sit.mensualiteAjustee,
    })
  }
  return lines
}

export function totalBring(lines: BringLine[]): number {
  return round2(lines.reduce((s, l) => s + l.amount, 0))
}

export function formatReminderBody(
  member: Member,
  session: MonthSession,
  lines: BringLine[],
  sit: MemberMonthSituation,
  currency: string,
): string {
  const monthLabel = `${MONTHS_FR[session.month - 1]} ${session.year}`
  const money = (n: number) => formatMoney(n, currency)
  const parts: string[] = [
    `Bonjour ${displayName(member)},`,
    '',
    `Rappel de début de mois — réunion du ${session.day} ${monthLabel}.`,
    '',
    'Après analyse de ta situation, voici ce que tu dois apporter :',
  ]
  if (lines.length === 0) {
    parts.push('— Aucun montant saisi pour l’instant (vérifier avec le bureau).')
  } else {
    for (const line of lines) {
      parts.push(`• ${line.label} : ${money(line.amount)}`)
    }
    parts.push('', `Total estimé : ${money(totalBring(lines))}`)
  }
  if (sit.isPostulant) {
    parts.push(
      '',
      `Tu es postulant à la cotisation collective (part souhaitée : ${money(sit.potRecu)}).`,
    )
  }
  if (sit.capitalEmpruntDu > 0.009 || sit.interetsEmpruntDus > 0.009) {
    parts.push(
      '',
      `Emprunts en cours : capital ${money(sit.capitalEmpruntDu)} · intérêts ${money(sit.interetsEmpruntDus)}.`,
    )
  }
  if (sit.echeancierRestant > 0.009) {
    parts.push(
      '',
      `Reste d’échéancier : ${money(sit.echeancierRestant)}.`,
    )
  }
  if (sit.fondAideARecompleter > 0.009) {
    parts.push(
      '',
      `Fond d’aide à recompléter : ${money(sit.fondAideARecompleter)} (solde ${money(sit.fondAideSolde)}).`,
    )
  }
  parts.push('', 'Ouvre Ma Tontine (appli Android / iPhone) pour le détail à jour.')
  return parts.join('\n')
}

/** Crée un message de rappel pour un membre / une séance. */
export function buildMonthlyReminderMessage(
  member: Member,
  session: MonthSession,
  sit: MemberMonthSituation,
  settings: AssociationSettings,
): InternalMessage {
  const lines = buildBringList(sit, settings)
  const monthLabel = `${MONTHS_FR[session.month - 1]} ${session.year}`
  return {
    id: uid(),
    memberId: member.id,
    kind: 'monthly_reminder',
    title: `Réunion ${monthLabel} — à apporter`,
    body: formatReminderBody(member, session, lines, sit, settings.currency),
    lines,
    totalToBring: totalBring(lines),
    sessionId: session.id,
    year: session.year,
    month: session.month,
    createdAt: new Date().toISOString(),
    readAt: null,
  }
}

/**
 * Génère (ou régénère) les rappels du mois pour tous les membres.
 * Remplace les anciens rappels non lus du même mois/session.
 */
export function generateMonthlyReminders(
  existing: InternalMessage[],
  session: MonthSession,
  sessions: MonthSession[],
  members: Member[],
  loans: Loan[],
  aidFundBalances: Record<string, number>,
  settings: AssociationSettings,
  _aidEvents?: AidEvent[],
): InternalMessage[] {
  const situations = computeMemberMonthSituations(
    session,
    sessions,
    members,
    loans,
    aidFundBalances,
  )
  const sitById = new Map(situations.map((s) => [s.memberId, s]))
  const kept = existing.filter(
    (m) =>
      !(
        m.kind === 'monthly_reminder' &&
        m.year === session.year &&
        m.month === session.month
      ),
  )
  const created = members.map((member) => {
    const sit = sitById.get(member.id) || {
      memberId: member.id,
      cotisation: 0,
      cotisationSuggeree: 0,
      repas: 0,
      projet: 0,
      epargne: 0,
      fondDeCaisse: 0,
      emprunt: 0,
      remboursement: 0,
      remboursementInteret: 0,
      potRecu: 0,
      isPostulant: false,
      echeancierRestant: 0,
      mensualiteAjustee: 0,
      capitalEmpruntDu: 0,
      interetsEmpruntDus: 0,
      fondAideSolde: 0,
      fondAideARecompleter: 0,
    }
    return buildMonthlyReminderMessage(member, session, sit, settings)
  })
  return [...kept, ...created]
}
