import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatMoney, round2 } from './finance'
import { displayName } from './members'
import {
  computeMemberYearReviews,
  type MemberYearReview,
} from './yearReview'
import { MONTHS_FR, type AidEvent, type Loan, type Member, type MonthSession } from '../types'

type DocWithTable = jsPDF & { lastAutoTable?: { finalY: number } }

function money(n: number): string {
  return formatMoney(n).replace(/\u202f/g, ' ').replace(/\u00a0/g, ' ')
}

function drawHeader(
  doc: jsPDF,
  pageWidth: number,
  title: string,
  subtitle: string,
): void {
  doc.setFillColor(26, 35, 50)
  doc.rect(0, 0, pageWidth, 26, 'F')
  doc.setTextColor(198, 122, 61)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(title, 12, 11)
  doc.setTextColor(247, 248, 250)
  doc.setFontSize(10)
  doc.text(subtitle, 12, 19)
}

/**
 * PDF complet de la situation de tous les membres —
 * destiné à être partagé dans le groupe de la réunion.
 */
export function downloadGroupSituationPdf(params: {
  year: number
  asOfMonth?: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
}): void {
  const {
    year,
    asOfMonth,
    members,
    sessions,
    loans,
    aidFundBalances,
    aidEvents,
  } = params

  const reviews = computeMemberYearReviews(
    year,
    members,
    sessions,
    loans,
    aidFundBalances,
    aidEvents,
    asOfMonth,
  )

  const memberMap = new Map(members.map((m) => [m.id, m]))
  const sorted = [...reviews].sort((a, b) => {
    const na = memberMap.get(a.memberId)
    const nb = memberMap.get(b.memberId)
    return displayName(na!).localeCompare(displayName(nb!), 'fr')
  })

  const asOfLabel =
    asOfMonth != null && asOfMonth >= 1 && asOfMonth <= 12
      ? MONTHS_FR[asOfMonth - 1]
      : 'fin d’année'
  const generated = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()

  drawHeader(
    doc,
    pageWidth,
    'Amis Solidaires — Situation de tous les membres',
    `Année ${year} · Arrêté ${asOfLabel} · Généré le ${generated}`,
  )

  const totals = sorted.reduce(
    (acc, r) => {
      acc.cotisation += r.cotisation
      acc.emprunt += r.emprunt
      acc.remboursement += r.remboursement
      acc.remboursementInteret += r.remboursementInteret
      acc.potsRecus += r.potsRecus
      acc.aRamenerCotisation += r.aRamenerCotisation
      acc.aRamenerCapitalEmprunt += r.aRamenerCapitalEmprunt
      acc.aRamenerInteretsEmprunt += r.aRamenerInteretsEmprunt
      acc.aRamenerTotal += r.aRamenerTotal
      acc.epargne += r.epargne
      return acc
    },
    {
      cotisation: 0,
      emprunt: 0,
      remboursement: 0,
      remboursementInteret: 0,
      potsRecus: 0,
      aRamenerCotisation: 0,
      aRamenerCapitalEmprunt: 0,
      aRamenerInteretsEmprunt: 0,
      aRamenerTotal: 0,
      epargne: 0,
    },
  )

  autoTable(doc, {
    startY: 32,
    head: [
      [
        'Membre',
        'Cotis.',
        'Cotisations',
        'Emprunts',
        'Remb. cap.',
        'Remb. int.',
        'Cotis. reste',
        'Capital dû',
        'Intérêts dus',
        'À RAMENER',
        'Épargne',
      ],
    ],
    body: sorted.map((r) => {
      const m = memberMap.get(r.memberId)!
      return [
        displayName(m),
        money(r.cotisation),
        `${money(r.potsRecus)}${r.potsCount ? ` (${r.potsCount})` : ''}`,
        money(r.emprunt),
        money(r.remboursement),
        money(r.remboursementInteret),
        money(r.aRamenerCotisation),
        money(r.aRamenerCapitalEmprunt),
        money(r.aRamenerInteretsEmprunt),
        money(r.aRamenerTotal),
        money(r.epargne),
      ]
    }),
    foot: [
      [
        'TOTAL',
        money(round2(totals.cotisation)),
        money(round2(totals.potsRecus)),
        money(round2(totals.emprunt)),
        money(round2(totals.remboursement)),
        money(round2(totals.remboursementInteret)),
        money(round2(totals.aRamenerCotisation)),
        money(round2(totals.aRamenerCapitalEmprunt)),
        money(round2(totals.aRamenerInteretsEmprunt)),
        money(round2(totals.aRamenerTotal)),
        money(round2(totals.epargne)),
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 1.6, overflow: 'linebreak' },
    headStyles: {
      fillColor: [26, 35, 50],
      textColor: [247, 248, 250],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    footStyles: {
      fillColor: [198, 122, 61],
      textColor: [26, 35, 50],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: { fillColor: [244, 246, 249] },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: 'bold' },
      9: { fontStyle: 'bold' },
    },
  })

  let y = ((doc as DocWithTable).lastAutoTable?.finalY ?? 40) + 8
  if (y > 170) {
    doc.addPage()
    drawHeader(
      doc,
      pageWidth,
      'Amis Solidaires — Détail par membre',
      `Année ${year} · À ramener en décembre`,
    )
    y = 32
  } else {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(26, 35, 50)
    doc.text('Détail — total à ramener par membre', 12, y)
    y += 3
  }

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Membre',
        'Mois éch.',
        'Cotisation restante',
        'Capital emprunts',
        'Intérêts emprunts',
        'TOTAL À RAMENER',
        'Fond d’aide',
        'À recompléter',
      ],
    ],
    body: sorted.map((r: MemberYearReview) => {
      const m = memberMap.get(r.memberId)!
      return [
        displayName(m),
        String(r.moisRestantsEcheancier),
        money(r.aRamenerCotisation),
        money(r.aRamenerCapitalEmprunt),
        money(r.aRamenerInteretsEmprunt),
        money(r.aRamenerTotal),
        money(r.fondAideSolde),
        money(r.fondAideARecompleter),
      ]
    }),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: {
      fillColor: [26, 35, 50],
      textColor: [247, 248, 250],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [244, 246, 249] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 36 },
      5: { fontStyle: 'bold', fillColor: [252, 240, 224] },
    },
  })

  const pageCount = doc.getNumberOfPages()
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(92, 107, 122)
    doc.text(
      `Document de réunion — Amis Solidaires · ${i}/${pageCount}`,
      12,
      doc.internal.pageSize.getHeight() - 6,
    )
  }

  doc.save(`situation-groupe-amis-solidaires-${year}.pdf`)
}
