import {
  MONTHS_FR,
  type AssociationSettings,
  type InternalMessage,
  type Loan,
  type Member,
  type MonthSession,
} from '../types'
import {
  computePotShareSummary,
  formatBeneficiariesLabel,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import {
  formatMoney,
  outstandingLoans,
  round2,
  sessionTotals,
} from './finance'
import { displayName } from './members'
import { computeMemberMonthSituations } from './memberSituation'
import { potTotalWithRetour } from './retourEnCaisse'
import { uid } from './storage'

function money(n: number, currency: string): string {
  return formatMoney(n, currency)
}

function emptyEntryAmounts() {
  return {
    cotisation: 0,
    repas: 0,
    projet: 0,
    epargne: 0,
    fondDeCaisse: 0,
    emprunt: 0,
    remboursement: 0,
    remboursementInteret: 0,
  }
}

/**
 * Rapport détaillé de la séance clôturée, personnalisé pour un membre.
 */
export function buildSessionCloseReportMessage(
  member: Member,
  session: MonthSession,
  members: Member[],
  loans: Loan[],
  sessions: MonthSession[],
  aidFundBalances: Record<string, number>,
  settings: AssociationSettings,
): InternalMessage {
  const currency = settings.currency
  const m = (n: number) => money(n, currency)
  const label = `${session.day} ${MONTHS_FR[session.month - 1]} ${session.year}`
  const totals = sessionTotals(session)
  const potShare = computePotShareSummary(
    session,
    potTotalWithRetour(session),
  )
  const entry =
    session.entries.find((e) => e.memberId === member.id) || {
      memberId: member.id,
      ...emptyEntryAmounts(),
    }
  const situations = computeMemberMonthSituations(
    session,
    sessions,
    members,
    loans,
    aidFundBalances,
  )
  const sit = situations.find((s) => s.memberId === member.id)
  const openLoans = outstandingLoans(loans).filter(
    (l) => l.memberId === member.id,
  )
  const bureau = session.bureau
  const nameOf = (id: string | null | undefined) => {
    if (!id) return '—'
    const found = members.find((x) => x.id === id)
    return found ? displayName(found) : '—'
  }

  const lines: { label: string; amount: number }[] = []
  if (entry.cotisation > 0.009)
    lines.push({ label: 'Cotisation versée', amount: entry.cotisation })
  if (entry.repas > 0.009)
    lines.push({ label: 'Repas', amount: entry.repas })
  if (entry.projet > 0.009)
    lines.push({ label: 'Projet', amount: entry.projet })
  if (entry.fondDeCaisse > 0.009)
    lines.push({ label: 'Fond de caisse', amount: entry.fondDeCaisse })
  if (entry.epargne > 0.009)
    lines.push({ label: 'Épargne', amount: entry.epargne })
  if (entry.emprunt > 0.009)
    lines.push({ label: 'Emprunt du jour', amount: entry.emprunt })
  if (entry.remboursement > 0.009)
    lines.push({ label: 'Remb. capital', amount: entry.remboursement })
  if (entry.remboursementInteret > 0.009) {
    lines.push({
      label: 'Remb. intérêts',
      amount: entry.remboursementInteret,
    })
  }
  if (sit?.isPostulant && sit.potRecu > 0.009) {
    lines.push({ label: 'Part de cotisation reçue', amount: sit.potRecu })
  }

  const totalPerso = round2(lines.reduce((s, l) => s + l.amount, 0))

  const parts: string[] = [
    `Bonjour ${displayName(member)},`,
    '',
    `Rapport de la réunion du ${label} (séance clôturée).`,
    '',
    '— Synthèse du groupe —',
    `Cotisations : ${m(totals.cotisation)} · Parts attribuées : ${m(potShare.allocated)} · Retour en caisse : ${m(potShare.retourEnCaisse)}`,
    `Épargne : ${m(totals.epargne)} · Fond de caisse : ${m(totals.fondDeCaisse)}`,
    `Emprunts du jour : ${m(totals.emprunt)} · Remb. capital : ${m(totals.remboursement)} · Remb. intérêts : ${m(totals.remboursementInteret)}`,
    `Postulants : ${
      normalizeSessionBeneficiaries(session).length
        ? formatBeneficiariesLabel(session, members)
        : 'aucun'
    }`,
    `Bureau : Président ${nameOf(bureau?.presidentId)} · Trésorier ${nameOf(bureau?.tresorierId)} · Censeur ${nameOf(bureau?.censeurId)} · Commissaire ${nameOf(bureau?.commissaireId)}`,
    '',
    '— Ton détail —',
  ]

  if (lines.length === 0) {
    parts.push('Aucune opération saisie pour toi sur cette séance.')
  } else {
    for (const line of lines) {
      parts.push(`• ${line.label} : ${m(line.amount)}`)
    }
    parts.push(`Total de tes lignes : ${m(totalPerso)}`)
  }

  if (sit) {
    parts.push(
      '',
      `Situation après séance : capital emprunt dû ${m(sit.capitalEmpruntDu)} · intérêts dus ${m(sit.interetsEmpruntDus)} · échéancier restant ${m(sit.echeancierRestant)} · fond d’aide ${m(sit.fondAideSolde)} (à recompléter ${m(sit.fondAideARecompleter)}).`,
    )
  }

  if (openLoans.length > 0) {
    parts.push('', 'Emprunts encore ouverts :')
    for (const loan of openLoans) {
      parts.push(
        `• ${m(loan.remainingPrincipal ?? loan.originalAmount)} restant (emprunté le ${loan.borrowDate})`,
      )
    }
  }

  const cr = (session.compteRendu || '').trim()
  if (cr) {
    parts.push('', '— Compte rendu —', cr)
  }

  parts.push(
    '',
    'Tu peux retrouver ce message dans l’onglet Messages de Ma Tontine.',
  )

  return {
    id: uid(),
    memberId: member.id,
    kind: 'session_report',
    title: `Rapport de séance — ${label}`,
    body: parts.join('\n'),
    lines,
    totalToBring: totalPerso,
    sessionId: session.id,
    year: session.year,
    month: session.month,
    createdAt: new Date().toISOString(),
    readAt: null,
  }
}

/**
 * Envoie (ou remplace) le rapport de clôture à tous les membres pour cette séance.
 */
export function generateSessionCloseReports(
  existing: InternalMessage[],
  session: MonthSession,
  sessions: MonthSession[],
  members: Member[],
  loans: Loan[],
  aidFundBalances: Record<string, number>,
  settings: AssociationSettings,
): InternalMessage[] {
  const kept = existing.filter(
    (m) =>
      !(
        m.kind === 'session_report' &&
        m.sessionId === session.id
      ),
  )
  const created = members.map((member) =>
    buildSessionCloseReportMessage(
      member,
      session,
      members,
      loans,
      sessions,
      aidFundBalances,
      settings,
    ),
  )
  return [...kept, ...created]
}
