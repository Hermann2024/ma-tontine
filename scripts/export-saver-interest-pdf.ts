/**
 * Génère le PDF détail intérêts épargne (William, Anita, ou tous).
 *
 * Usage :
 *   npx tsx scripts/export-saver-interest-pdf.ts
 *   MEMBERS=william,anita YEAR=2026 npx tsx scripts/export-saver-interest-pdf.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { settingsFromState } from '../src/lib/settings'
import { buildSaverInterestDetailPdf } from '../src/lib/saverInterestPdf'
import { computeSaverInterestDetails } from '../src/lib/saverInterestDetail'
import { displayName } from '../src/lib/members'
import type { AppState } from '../src/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outDir = path.join(root, 'exports', 'interets-epargne')

function loadState(): AppState {
  const slug = (process.env.TENANT || 'amis-solidaires').trim()
  const candidates = [
    path.join(root, 'data', 'tenants', slug, 'tontine.json'),
    path.join(root, 'data', 'tontine.json'),
    path.join(root, 'data', 'tontine-last-good.json'),
  ]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    return JSON.parse(fs.readFileSync(file, 'utf8')) as AppState
  }
  throw new Error(
    `Aucune donnée tontine.json trouvée (TENANT=${slug})`,
  )
}

function matchMembers(state: AppState, filter: string[]): string[] {
  if (filter.length === 0) return []
  const needles = filter.map((s) => s.toLowerCase())
  return state.members
    .filter((m) => {
      const name = displayName(m).toLowerCase()
      const id = m.id.toLowerCase()
      return needles.some((n) => name.includes(n) || id.includes(n))
    })
    .map((m) => m.id)
}

function main() {
  const state = loadState()
  const settings = settingsFromState(state)
  const year = Number(process.env.YEAR || 2026)
  const filterRaw = (process.env.MEMBERS || 'william,anita')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const memberIds = matchMembers(state, filterRaw)

  if (filterRaw.length > 0 && memberIds.length === 0) {
    throw new Error(`Aucun membre trouvé pour: ${filterRaw.join(', ')}`)
  }

  fs.mkdirSync(outDir, { recursive: true })

  const report = computeSaverInterestDetails(
    year,
    state.members,
    state.sessions,
    state.loans,
    settings,
  )
  console.log(`Année ${year} — intérêts redistribués: ${report.totalInterestToSavers} €`)
  for (const d of report.details) {
    if (memberIds.length > 0 && !memberIds.includes(d.memberId)) continue
    console.log(
      `  ${d.memberName}: épargne ${d.epargneVersee} · prêtée ${d.fundedAmount} · intérêts ${d.interetEngendre}`,
    )
  }

  // PDF groupe filtré (William + Anita)
  const group = buildSaverInterestDetailPdf({
    year,
    members: state.members,
    sessions: state.sessions,
    loans: state.loans,
    settings,
    memberIds: memberIds.length > 0 ? memberIds : undefined,
  })
  const groupPath = path.join(outDir, group.filename)
  fs.writeFileSync(groupPath, group.bytes)
  console.log(`Écrit: ${groupPath}`)

  // PDF individuels
  for (const id of memberIds) {
    const member = state.members.find((m) => m.id === id)
    if (!member) continue
    const one = buildSaverInterestDetailPdf({
      year,
      members: state.members,
      sessions: state.sessions,
      loans: state.loans,
      settings,
      memberIds: [id],
    })
    const onePath = path.join(outDir, one.filename)
    fs.writeFileSync(onePath, one.bytes)
    console.log(`Écrit: ${onePath}`)
  }
}

main()
