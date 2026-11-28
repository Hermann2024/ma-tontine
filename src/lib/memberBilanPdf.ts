import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatMoney } from './finance'
import { displayName } from './members'
import type { MemberYearReview } from './yearReview'
import type { Member } from '../types'

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

/** PDF bilan annuel d'un membre (cotisations, emprunts, total à ramener en décembre). */
export function downloadMemberBilanPdf(params: {
  year: number
  member: Member
  review: MemberYearReview
}): void {
  const { year, member, review } = params
  const name = displayName(member)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFillColor(15, 61, 62)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(232, 184, 109)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('Amis Solidaires — Bilan membre', 14, 12)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(11)
  doc.text(`${name} — année ${year}`, 14, 20)

  let y = 36
  doc.setTextColor(30, 30, 30)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Mouvements de l\'année', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Cotisations versées', money(review.cotisation)],
      ['Emprunts pris', money(review.emprunt)],
      ['Remboursements capital', money(review.remboursement)],
      ['Remboursements intérêts', money(review.remboursementInteret)],
      [
        `Cotisations reçues (${review.potsCount})`,
        money(review.potsRecus),
      ],
      ['Épargne versée', money(review.epargne)],
      ['Intérêts épargne (prévus)', money(review.epargneInterets)],
      ['Repas', money(review.repas)],
      ['Projet', money(review.projet)],
      ['Fond de caisse', money(review.fondDeCaisse)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [15, 61, 62],
      textColor: [248, 244, 234],
    },
    columnStyles: {
      1: { halign: 'right' },
    },
  })

  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('À ramener pour la séance de décembre', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Poste', 'Montant']],
    body: [
      [
        `Cotisation restante (échéancier)${
          review.moisRestantsEcheancier > 0
            ? ` — ${review.moisRestantsEcheancier} mois`
            : ''
        }`,
        money(review.aRamenerCotisation),
      ],
      ['Capital emprunts restant', money(review.aRamenerCapitalEmprunt)],
      ['Intérêts emprunts dus', money(review.aRamenerInteretsEmprunt)],
      ['TOTAL À RAMENER', money(review.aRamenerTotal)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [15, 61, 62],
      textColor: [248, 244, 234],
    },
    columnStyles: {
      1: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 3) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = [232, 184, 109]
        data.cell.styles.textColor = [15, 61, 62]
      }
    },
  })

  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 10
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Autres soldes', 14, y)
  y += 4

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Fond d\'aide', money(review.fondAideSolde)],
      ['Fond d\'aide à recompléter', money(review.fondAideARecompleter)],
      ['Total épargne + intérêts', money(review.totalEpargnePlusInterets)],
    ],
    styles: { fontSize: 10, cellPadding: 2.5 },
    headStyles: {
      fillColor: [15, 61, 62],
      textColor: [248, 244, 234],
    },
    columnStyles: {
      1: { halign: 'right' },
    },
  })

  const safeName = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  doc.save(`bilan-${safeName}-${year}.pdf`)
}
