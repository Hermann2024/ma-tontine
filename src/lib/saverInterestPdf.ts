import { jsPDF } from 'jspdf'
import autoTableImport from 'jspdf-autotable'
import type {
  AssociationSettings,
  Loan,
  Member,
  MonthSession,
} from '../types'
import { DEFAULT_ASSOCIATION_SETTINGS } from '../types'
import { formatMoney, round2 } from './finance'
import {
  computeSaverInterestDetails,
  type SaverInterestDetail,
} from './saverInterestDetail'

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

function ensureSpace(doc: jsPDF, y: number, need: number): number {
  const pageHeight = doc.internal.pageSize.getHeight()
  if (y + need < pageHeight - 14) return y
  doc.addPage()
  return 18
}

function drawHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth()
  doc.setFillColor(42, 58, 77)
  doc.rect(0, 0, pageWidth, 28, 'F')
  doc.setTextColor(201, 146, 90)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text(title, 14, 12)
  doc.setTextColor(248, 244, 234)
  doc.setFontSize(10)
  doc.text(subtitle, 14, 20)
  return 36
}

function writeMemberBlock(
  doc: jsPDF,
  detail: SaverInterestDetail,
  startY: number,
): number {
  let y = ensureSpace(doc, startY, 40)
  doc.setTextColor(30, 30, 30)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(detail.memberName, 14, y)
  y += 5

  autoTable(doc, {
    startY: y,
    head: [['Libellé', 'Montant']],
    body: [
      ['Épargne versée (cumul)', money(detail.epargneVersee)],
      ['Dont réellement prêtée', money(detail.fundedAmount)],
      ['Intérêts gagnés', money(detail.interetEngendre)],
      ['Total à recevoir', money(detail.totalARecevoir)],
    ],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [42, 58, 77], textColor: [248, 244, 234] },
    columnStyles: { 1: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  })
  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 6

  if (detail.deposits.length > 0) {
    y = ensureSpace(doc, y, 28)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.text('Dépôts mois par mois', 14, y)
    y += 3
    autoTable(doc, {
      startY: y,
      head: [['Date', 'Montant']],
      body: detail.deposits.map((d) => [d.label, money(d.amount)]),
      styles: { fontSize: 8.5, cellPadding: 1.8 },
      headStyles: { fillColor: [70, 90, 110], textColor: [248, 244, 234] },
      columnStyles: { 1: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    })
    y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 6
  }

  y = ensureSpace(doc, y, 36)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text('Détail dépôt → prêt (intérêts)', 14, y)
  y += 3
  autoTable(doc, {
    startY: y,
    head: [
      [
        'Date emprunt',
        'Emprunteur',
        'Prêt',
        'Part prêtée',
        'Intérêts prêt',
        'Intérêts gagnés',
      ],
    ],
    body:
      detail.fundings.length > 0
        ? detail.fundings.map((f) => [
            f.borrowLabel,
            f.borrowerName,
            money(f.loanAmount),
            money(f.fundedAmount),
            money(f.loanInterest),
            money(f.shareInterest),
          ])
        : [['—', 'Aucun prêt financé', '—', '—', '—', '—']],
    styles: { fontSize: 8, cellPadding: 1.7 },
    headStyles: { fillColor: [42, 58, 77], textColor: [248, 244, 234] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  })
  return ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 12
}

function slugName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
}

export function saverInterestPdfFilename(
  year: number,
  memberIds?: string[],
  details?: SaverInterestDetail[],
): string {
  if (memberIds && memberIds.length === 1) {
    const name =
      details?.[0]?.memberName ||
      memberIds[0] ||
      'membre'
    return `detail-interets-epargne-${year}-${slugName(name)}.pdf`
  }
  return `detail-interets-epargne-${year}.pdf`
}

/** Construit le PDF (bytes) — détail intérêts épargne. */
export function buildSaverInterestDetailPdf(params: {
  year: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settings?: AssociationSettings
  memberIds?: string[]
  asOfDate?: string
}): { filename: string; bytes: Uint8Array } {
  const settings = params.settings || DEFAULT_ASSOCIATION_SETTINGS
  const report = computeSaverInterestDetails(
    params.year,
    params.members,
    params.sessions,
    params.loans,
    settings,
    params.asOfDate,
  )
  let details = report.details
  if (params.memberIds && params.memberIds.length > 0) {
    const wanted = new Set(params.memberIds)
    details = details.filter((d) => wanted.has(d.memberId))
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const assoc = settings.associationName || 'Association'
  let y = drawHeader(
    doc,
    `${assoc} — Détail intérêts épargne`,
    `Année ${params.year} · 5 % / 2 mois dès l'emprunt · dépôts segmentés`,
  )

  doc.setTextColor(30, 30, 30)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(
    "Un dépôt ne produit des intérêts que s'il est déjà versé à la date de l'emprunt et réellement prêté.",
    14,
    y,
    { maxWidth: 180 },
  )
  y += 8

  autoTable(doc, {
    startY: y,
    head: [['Indicateur', 'Montant']],
    body: [
      ['Intérêts totaux générés (emprunts)', money(report.totalLoanInterest)],
      [
        'Intérêts redistribués (parts prêtées)',
        money(report.totalInterestToSavers),
      ],
      ['Capital épargne effectivement prêté', money(report.totalFundedBySavings)],
    ],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [42, 58, 77], textColor: [248, 244, 234] },
    columnStyles: { 1: { halign: 'right' } },
  })
  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 8

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Épargnant',
        'Épargne versée',
        'Réellement prêtée',
        'Intérêts',
        'Total',
      ],
    ],
    body:
      details.length > 0
        ? details.map((d) => [
            d.memberName,
            money(d.epargneVersee),
            money(d.fundedAmount),
            money(d.interetEngendre),
            money(d.totalARecevoir),
          ])
        : [['Aucun épargnant', '—', '—', '—', '—']],
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [42, 58, 77], textColor: [248, 244, 234] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  })
  y = ((doc as DocWithTable).lastAutoTable?.finalY ?? y) + 12

  for (const detail of details) {
    y = writeMemberBlock(doc, detail, y)
  }

  const filename = saverInterestPdfFilename(
    params.year,
    params.memberIds,
    details,
  )
  return { filename, bytes: new Uint8Array(doc.output('arraybuffer')) }
}

/** PDF détail intérêts pour un ou plusieurs épargnants (navigateur). */
export function downloadSaverInterestDetailPdf(params: {
  year: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settings?: AssociationSettings
  memberIds?: string[]
  asOfDate?: string
}): void {
  const { filename, bytes } = buildSaverInterestDetailPdf(params)
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadMemberSaverInterestPdf(params: {
  year: number
  member: Member
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settings?: AssociationSettings
}): void {
  downloadSaverInterestDetailPdf({
    ...params,
    memberIds: [params.member.id],
  })
}

/** Utilitaire : part % affichée (info, pas base de calcul). */
export function saverSharePct(epargne: number, total: number): number {
  if (total <= 0.009) return 0
  return round2((epargne / total) * 100)
}
