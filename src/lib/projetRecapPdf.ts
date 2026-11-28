import { jsPDF } from 'jspdf'
import autoTableImport from 'jspdf-autotable'
import { MONTHS_FR, PROJET_ANNUEL } from '../types'
import { formatMoney, round2 } from './finance'
import type { MemberPotRecap } from './potSchedule'

const autoTable =
  typeof autoTableImport === 'function'
    ? autoTableImport
    : ((autoTableImport as unknown as { default: typeof autoTableImport })
        .default as typeof autoTableImport)

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number, currency = 'EUR'): string {
  return formatMoney(n, currency).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

/** Construit le PDF récap projet (bytes). */
export function buildProjetRecapPdf(params: {
  year: number
  asOfMonth: number
  recaps: MemberPotRecap[]
  projetAnnuel?: number
  currency?: string
  associationName?: string
}): { filename: string; bytes: Uint8Array } {
  const {
    year,
    asOfMonth,
    recaps,
    projetAnnuel = PROJET_ANNUEL,
    currency = 'EUR',
    associationName = 'Ma Tontine',
  } = params
  const asOfLabel = MONTHS_FR[asOfMonth - 1] ?? String(asOfMonth)
  const rows = [...recaps].sort(
    (a, b) =>
      b.projetReste - a.projetReste ||
      a.memberName.localeCompare(b.memberName),
  )
  const totalCible = round2(rows.length * projetAnnuel)
  const totalVerse = round2(rows.reduce((s, r) => s + r.projetVerse, 0))
  const totalReste = round2(rows.reduce((s, r) => s + r.projetReste, 0))

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFillColor(42, 58, 77)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(201, 146, 90)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(`${associationName} — Récap projet`, 14, 12)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(11)
  doc.text(
    `${projetAnnuel} ${currency} / an · ${year} (jan. - ${asOfLabel})`,
    14,
    20,
  )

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
      ['Cible annuelle (tous membres)', money(totalCible, currency)],
      ['Déjà versé', money(totalVerse, currency)],
      ['Reste à donner', money(totalReste, currency)],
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
  doc.text('Détail par membre', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Membre', 'Cible', 'Déjà versé', 'Reste à donner']],
    body: rows.map((r) => [
      r.memberName,
      money(r.projetCible, currency),
      money(r.projetVerse, currency),
      money(r.projetReste, currency),
    ]),
    foot: [
      [
        'Total',
        money(totalCible, currency),
        money(totalVerse, currency),
        money(totalReste, currency),
      ],
    ],
    styles: { fontSize: 9, cellPadding: 2.2 },
    headStyles: {
      fillColor: [42, 58, 77],
      textColor: [248, 244, 234],
    },
    footStyles: {
      fillColor: [232, 236, 240],
      textColor: [30, 30, 30],
      fontStyle: 'bold',
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 3) return
      const reste = rows[data.row.index]?.projetReste ?? 0
      data.cell.styles.textColor =
        reste > 0.009 ? [166, 90, 40] : [46, 125, 50]
    },
  })

  const filename = `recap-projet-${year}.pdf`
  return { filename, bytes: new Uint8Array(doc.output('arraybuffer')) }
}

/** PDF récapitulatif projet — tous les membres. */
export function downloadProjetRecapPdf(params: {
  year: number
  asOfMonth: number
  recaps: MemberPotRecap[]
  projetAnnuel?: number
  currency?: string
  associationName?: string
}): void {
  const { filename, bytes } = buildProjetRecapPdf(params)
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
