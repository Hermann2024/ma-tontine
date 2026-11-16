import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Member, YearEndSettlement } from '../types'
import { formatMoney, round2 } from './finance'
import { displayName } from './members'

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

/** PDF répartition épargne : capital + intérêts au prorata. */
export function downloadSavingsDistributionPdf(params: {
  year: number
  members: Member[]
  settlement: YearEndSettlement
}): void {
  const { year, members, settlement } = params
  const savers = settlement.lines
    .filter((l) => l.epargneVersee > 0.009)
    .sort((a, b) => b.epargneVersee - a.epargneVersee)

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFillColor(42, 58, 77)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(201, 146, 90)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('Amis Solidaires — Répartition épargne', 14, 12)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(11)
  doc.text(`Année ${year} — capital + intérêts au prorata`, 14, 20)

  let y = 36
  doc.setTextColor(30, 30, 30)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Totaux', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Épargne totale (capital)', money(settlement.totalEpargne)],
      ['Intérêts générés (emprunts)', money(settlement.totalInterets)],
      ['Total à verser', money(settlement.totalGeneral)],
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
  doc.text('Détail par épargnant', 14, y)
  y += 4

  const totalEpargne = settlement.totalEpargne || 1
  const body = savers.map((l) => {
    const member = members.find((m) => m.id === l.memberId)
    const name = member ? displayName(member) : l.memberId
    const part = round2((l.epargneVersee / totalEpargne) * 100)
    return [
      name,
      money(l.epargneVersee),
      `${part} %`,
      money(l.interetEngendre),
      money(l.total),
    ]
  })

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Épargnant',
        'Capital épargne',
        'Part',
        'Intérêts gagnés',
        'Total à recevoir',
      ],
    ],
    body:
      body.length > 0
        ? body
        : [['Aucun épargnant', '—', '—', '—', '—']],
    styles: { fontSize: 9, cellPadding: 2.2 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  })

  doc.save(`repartition-epargne-${year}.pdf`)
}
