import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  formatMoney,
  interestOnRemaining,
  sessionTotals,
  totalDue,
} from './finance'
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
  const beneficiary = session.beneficiaryId
    ? memberMap.get(session.beneficiaryId)
    : undefined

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

  doc.setFont('helvetica', 'bold')
  doc.text(
    `Beneficiaire du pot : ${beneficiary ? displayName(beneficiary) : 'Non designe'}`,
    14,
    y,
  )
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.text(
    `Pot : ${money(totals.cotisation)}  |  Fond de caisse : ${money(totals.fondDeCaisse)}  |  Emprunts : ${money(totals.emprunt)}  |  Remboursements : ${money(totals.remboursement)}`,
    14,
    y,
  )
  y += 8

  const body = session.entries.map((entry) => {
    const member = memberMap.get(entry.memberId)
    const isBenef = session.beneficiaryId === entry.memberId
    return [
      member ? displayName(member) : '—',
      isBenef ? 'Oui' : '',
      money(entry.cotisation),
      money(entry.repas),
      money(entry.projet),
      money(entry.fondDeCaisse),
      money(entry.emprunt),
      money(entry.remboursement),
    ]
  })

  body.push([
    'TOTAUX',
    '',
    money(totals.cotisation),
    money(totals.repas),
    money(totals.projet),
    money(totals.fondDeCaisse),
    money(totals.emprunt),
    money(totals.remboursement),
  ])

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Membre',
        'Benef.',
        'Cotisation',
        'Repas',
        'Projet',
        'Fond de caisse',
        'Emprunt',
        'Remboursement',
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

  const activeLoans = loans.filter((l) => l.status === 'actif')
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
          money(interestOnRemaining(loan)),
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
    doc.text('Echeanciers des pots', 14, cursorY)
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
