import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { MONTHS_FR } from '../types'
import { formatMoney } from './finance'
import type { MemberPotRecap } from './potSchedule'

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

/** PDF détail échéancier + emprunts + cotisation à ramener pour un membre. */
export function downloadMemberSchedulePdf(recap: MemberPotRecap): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const asOfLabel = MONTHS_FR[recap.asOfMonth - 1] ?? String(recap.asOfMonth)

  doc.setFillColor(42, 58, 77)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(201, 146, 90)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('Amis Solidaires — Détail membre', 14, 12)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(11)
  doc.text(
    `${recap.memberName} — ${recap.year} (au ${asOfLabel})`,
    14,
    20,
  )

  let y = 36
  doc.setTextColor(30, 30, 30)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Pots & cotisations', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      [
        recap.potsCount > 1
          ? `Pot cumulé (${recap.potMonthsLabel})`
          : recap.potsCount === 1
            ? `Pot reçu (${recap.potMonthsLabel})`
            : 'Pot reçu',
        money(recap.potAmountTotal),
      ],
      [
        `Cotisations jan. → ${asOfLabel}`,
        money(recap.cotisationsJanToAsOf),
      ],
      ['Reste à cotiser (échéancier)', money(recap.remainingToPay)],
      ['Mensualité suggérée', money(recap.nextInstallment)],
      ['Mois restants', String(recap.remainingMonths)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    columnStyles: { 1: { halign: 'right' } },
  })

  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 8

  if (recap.schedules.length > 0) {
    for (const schedule of recap.schedules) {
      if (y > 250) {
        doc.addPage()
        y = 20
      }
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text(
        `Échéancier — pot du ${schedule.potLabel} (${money(schedule.potAmount)})`,
        14,
        y,
      )
      y += 3

      const body =
        schedule.months.length > 0
          ? schedule.months.map((m) => [
              m.label,
              money(m.expected),
              money(m.paid),
              money(m.variance),
              money(m.remainingAfter),
            ])
          : [['—', '—', '—', '—', '—']]

      autoTable(doc, {
        startY: y,
        head: [['Mois', 'Prévu', 'Versé', 'Écart', 'Reste']],
        body,
        styles: { fontSize: 9, cellPadding: 2 },
        headStyles: {
          fillColor: [42, 58, 77],
          textColor: [248, 244, 234],
        },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
        },
      })
      y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 8
    }
  }

  if (y > 240) {
    doc.addPage()
    y = 20
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Emprunts', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Emprunt total (capital dû)', money(recap.empruntTotal)],
      ['Intérêts générés', money(recap.interetsGeneres)],
      [
        'Intérêts + remboursement (total dû)',
        money(recap.interetsPlusRemboursement),
      ],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    columnStyles: { 1: { halign: 'right' } },
  })

  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Cotisation à ramener', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Poste', 'Montant']],
    body: [
      ['Cotisation restante (échéancier)', money(recap.aRamenerCotisation)],
      ['Emprunt (capital)', money(recap.aRamenerEmprunt)],
      ['Intérêts dus', money(recap.aRamenerInterets)],
      ['TOTAL À RAMENER', money(recap.aRamenerTotal)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    columnStyles: { 1: { halign: 'right' } },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 3) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = [201, 146, 90]
        data.cell.styles.textColor = [42, 58, 77]
      }
    },
  })

  const safeName = recap.memberName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  doc.save(`detail-${safeName}-${recap.year}.pdf`)
}
