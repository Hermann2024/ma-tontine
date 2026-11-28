import { jsPDF } from 'jspdf'
import autoTableImport from 'jspdf-autotable'
import { MONTHS_FR } from '../types'
import { formatMoney } from './finance'
import type { MemberPotRecap } from './potSchedule'

// CJS/ESM interop (Node tsx vs Vite navigateur)
const autoTable =
  typeof autoTableImport === 'function'
    ? autoTableImport
    : ((autoTableImport as unknown as { default: typeof autoTableImport })
        .default as typeof autoTableImport)

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

export function memberSchedulePdfFilename(recap: MemberPotRecap): string {
  const safeName = recap.memberName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return `detail-${safeName}-${recap.year}.pdf`
}

/** Construit le PDF (bytes) — détail échéancier + emprunts + à ramener. */
export function buildMemberSchedulePdf(recap: MemberPotRecap): {
  filename: string
  bytes: Uint8Array
} {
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
  doc.text('Cotisation & versements', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      [
        recap.potsCount > 1
          ? `Cotisation cumulée (${recap.potMonthsLabel})`
          : recap.potsCount === 1
            ? `Cotisation reçue (${recap.potMonthsLabel})`
            : 'Cotisation reçue',
        money(recap.potAmountTotal),
      ],
      [
        `Cotisations jan. - ${asOfLabel}`,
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
        `Échéancier — cotisation du ${schedule.potLabel} (${money(schedule.potAmount)})`,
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
  doc.text('Emprunts — synthèse', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Capital encore dû', money(recap.empruntTotal)],
      ['Intérêts générés', money(recap.interetsGeneres)],
      ['Intérêts encore dus', money(recap.interetsDus)],
      [
        'Capital + intérêts dus',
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

  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 8

  if (recap.loanEvents.length > 0) {
    if (y > 230) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text('Détail par mois (emprunts & remboursements)', 14, y)
    y += 4

    autoTable(doc, {
      startY: y,
      head: [['Mois', 'Type', 'Montant']],
      body: recap.loanEvents.map((e) => [
        e.label,
        e.kindLabel,
        money(e.amount),
      ]),
      styles: { fontSize: 10, cellPadding: 2.5 },
      headStyles: {
        fillColor: [42, 58, 77],
        textColor: [248, 244, 234],
      },
      columnStyles: { 2: { halign: 'right' } },
      didParseCell: (data) => {
        if (data.section !== 'body' || data.column.index !== 1) return
        const kind = recap.loanEvents[data.row.index]?.kind
        if (kind === 'emprunt') {
          data.cell.styles.textColor = [166, 90, 40]
          data.cell.styles.fontStyle = 'bold'
        } else if (kind === 'remboursement') {
          data.cell.styles.textColor = [46, 125, 50]
          data.cell.styles.fontStyle = 'bold'
        } else if (kind === 'interets') {
          data.cell.styles.textColor = [25, 118, 120]
          data.cell.styles.fontStyle = 'bold'
        }
      },
    })
    y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10
  } else {
    y += 2
  }

  if (y > 240) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(`Projet (${recap.projetCible} EUR / an)`, 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Cible annuelle', money(recap.projetCible)],
      ['Déjà versé', money(recap.projetVerse)],
      ['Reste à donner', money(recap.projetReste)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    columnStyles: { 1: { halign: 'right' } },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 2) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor =
          recap.projetReste > 0.009 ? [255, 236, 230] : [232, 245, 233]
      }
    },
  })
  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10

  if (recap.epargneCapital > 0.009) {
    if (y > 240) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text('Épargne (à recevoir)', 14, y)
    y += 4

    autoTable(doc, {
      startY: y,
      head: [['Libellé', 'Montant']],
      body: [
        ['Capital épargne', money(recap.epargneCapital)],
        [
          `Intérêts gagnés (prorata ${recap.epargnePartPct} %)`,
          money(recap.epargneInterets),
        ],
        ['Total épargne + intérêts', money(recap.epargneTotalARecevoir)],
      ],
      styles: { fontSize: 10, cellPadding: 2.5 },
      headStyles: {
        fillColor: [42, 58, 77],
        textColor: [248, 244, 234],
      },
      columnStyles: { 1: { halign: 'right' } },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === 2) {
          data.cell.styles.fontStyle = 'bold'
          data.cell.styles.fillColor = [232, 245, 233]
        }
      },
    })
    y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10
  }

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

  const filename = memberSchedulePdfFilename(recap)
  const arrayBuffer = doc.output('arraybuffer')
  return { filename, bytes: new Uint8Array(arrayBuffer) }
}

/** PDF détail échéancier + emprunts + cotisation à ramener pour un membre. */
export function downloadMemberSchedulePdf(recap: MemberPotRecap): void {
  const { filename, bytes } = buildMemberSchedulePdf(recap)
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
