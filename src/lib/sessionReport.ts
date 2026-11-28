import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  formatMoney,
  interestRemainingOnPeriod,
  outstandingLoans,
  sessionTotals,
  totalDue,
} from './finance'
import {
  computePotShareSummary,
  formatBeneficiariesLabel,
  isSessionBeneficiary,
  normalizeSessionBeneficiaries,
} from './beneficiaries'
import { potTotalWithRetour } from './retourEnCaisse'
import { displayName } from './members'
import { computeYearPotSchedules } from './potSchedule'
import { MONTHS_FR, type Loan, type Member, type MonthSession } from '../types'

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

function sessionLabel(session: MonthSession): string {
  return `${session.day} ${MONTHS_FR[session.month - 1]} ${session.year}`
}

export function downloadSessionReport(params: {
  session: MonthSession
  members: Member[]
  loans: Loan[]
  sessions: MonthSession[]
}): void {
  const { session, members, loans, sessions } = params
  const memberMap = new Map(members.map((m) => [m.id, m]))
  const totals = sessionTotals(session)
  const benefShares = normalizeSessionBeneficiaries(session)
  const potShare = computePotShareSummary(session, potTotalWithRetour(session))

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const label = sessionLabel(session)

  doc.setFillColor(15, 61, 62)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(232, 184, 109)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.text('Ma Tontine — Amis Solidaires', 14, 13)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(12)
  doc.text(`Rapport de seance — ${label}`, 14, 22)

  doc.setTextColor(20, 42, 37)
  doc.setFontSize(10)
  let y = 36

  const bureau = session.bureau
  const nameOf = (id: string | null | undefined) => {
    if (!id) return '—'
    const m = memberMap.get(id)
    return m ? displayName(m) : '—'
  }

  doc.setFont('helvetica', 'bold')
  doc.text(
    `Bureau du jour : President ${nameOf(bureau?.presidentId)}  |  Tresorier ${nameOf(bureau?.tresorierId)}  |  Censeur ${nameOf(bureau?.censeurId)}  |  Commissaire ${nameOf(bureau?.commissaireId)}`,
    14,
    y,
  )
  y += 6
  doc.text(
    `Beneficiaires de la cotisation : ${
      benefShares.length
        ? formatBeneficiariesLabel(session, members)
        : 'Non designates'
    }`,
    14,
    y,
  )
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.text(
    `Cotisations : ${money(totals.cotisation)}  |  Pris : ${money(potShare.allocated)}  |  Retour en caisse : ${money(potShare.retourEnCaisse)}  |  Fond de caisse : ${money(totals.fondDeCaisse)}  |  Epargne : ${money(totals.epargne)}`,
    14,
    y,
  )
  y += 5
  doc.text(
    `Emprunts : ${money(totals.emprunt)}  |  Remb. capital : ${money(totals.remboursement)}  |  Remb. interets : ${money(totals.remboursementInteret)}`,
    14,
    y,
  )
  y += 8

  const body = session.entries.map((entry) => {
    const member = memberMap.get(entry.memberId)
    const isBenef = isSessionBeneficiary(session, entry.memberId)
    const share = benefShares.find((b) => b.memberId === entry.memberId)
    return [
      member ? displayName(member) : '—',
      isBenef ? money(share?.amount ?? 0) : '',
      money(entry.cotisation),
      money(entry.repas),
      money(entry.projet),
      money(entry.fondDeCaisse),
      money(entry.epargne || 0),
      money(entry.emprunt),
      money(entry.remboursement || 0),
      money(entry.remboursementInteret || 0),
    ]
  })

  body.push([
    'TOTAUX',
    '',
    money(totals.cotisation),
    money(totals.repas),
    money(totals.projet),
    money(totals.fondDeCaisse),
    money(totals.epargne),
    money(totals.emprunt),
    money(totals.remboursement),
    money(totals.remboursementInteret),
  ])

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Membre',
        'Cotisation recue',
        'Cotisation',
        'Repas',
        'Projet',
        'Fond de caisse',
        'Epargne',
        'Emprunt',
        'Remb. capital',
        'Remb. interet',
      ],
    ],
    body,
    styles: {
      fontSize: 8,
      cellPadding: 2,
      textColor: [20, 42, 37],
    },
    headStyles: {
      fillColor: [15, 61, 62],
      textColor: [248, 244, 234],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [247, 243, 234],
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === body.length - 1) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = [232, 184, 109]
      }
    },
  })

  let cursorY = (doc as DocWithTable).lastAutoTable?.finalY ?? y
  cursorY += 10

  const activeLoans = outstandingLoans(loans)
  if (activeLoans.length > 0) {
    if (cursorY > 170) {
      doc.addPage()
      cursorY = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text('Emprunts en cours', 14, cursorY)
    cursorY += 4

    autoTable(doc, {
      startY: cursorY,
      head: [
        [
          'Membre',
          'Emprunt initial',
          'Capital restant',
          'Interet (5%)',
          'Total du',
          'Echeance',
        ],
      ],
      body: activeLoans.map((loan) => {
        const m = memberMap.get(loan.memberId)
        return [
          m ? displayName(m) : '—',
          money(loan.originalAmount),
          money(loan.remainingPrincipal),
          money(interestRemainingOnPeriod(loan)),
          money(totalDue(loan)),
          loan.dueDate,
        ]
      }),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: {
        fillColor: [15, 61, 62],
        textColor: [248, 244, 234],
      },
    })

    cursorY = ((doc as DocWithTable).lastAutoTable?.finalY ?? cursorY) + 10
  }

  const schedules = computeYearPotSchedules(
    sessions,
    members,
    session.year,
    session.month,
  )
  if (schedules.length > 0) {
    if (cursorY > 150) {
      doc.addPage()
      cursorY = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text('Echeanciers des cotisations', 14, cursorY)
    cursorY += 4

    autoTable(doc, {
      startY: cursorY,
      head: [
        [
          'Beneficiaire',
          'Date pot',
          'Pot',
          'Deja cotise',
          'Dette initiale',
          'Reste',
          'Mensualite',
        ],
      ],
      body: schedules.map((s) => [
        s.memberName,
        s.potLabel,
        money(s.potAmount),
        money(s.previousCotisations),
        money(s.initialRemaining),
        money(s.remainingToPay),
        money(s.nextInstallment),
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: {
        fillColor: [15, 61, 62],
        textColor: [248, 244, 234],
      },
    })

    cursorY = ((doc as DocWithTable).lastAutoTable?.finalY ?? cursorY) + 10
  }

  if (cursorY > 175) {
    doc.addPage()
    cursorY = 20
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Compte rendu de la reunion', 14, cursorY)
  cursorY += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const cr = session.compteRendu.trim() || 'Aucun compte rendu saisi.'
  const lines = doc.splitTextToSize(cr, pageWidth - 28)
  doc.text(lines, 14, cursorY)

  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(100)
    doc.text(
      `Ma Tontine — Rapport du ${label} — page ${i}/${pageCount}`,
      14,
      doc.internal.pageSize.getHeight() - 8,
    )
  }

  const fileDate = `${session.year}-${String(session.month).padStart(2, '0')}-${String(session.day).padStart(2, '0')}`
  doc.save(`rapport-tontine-${fileDate}.pdf`)
}
