/**
 * Écrit récap projet + PDF échéance pot de tous les membres
 * dans ~/Downloads/recap tontine
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMemberSchedulePdf } from '../src/lib/memberSchedulePdf'
import { computeMemberPotRecaps } from '../src/lib/potSchedule'
import { buildProjetRecapPdf } from '../src/lib/projetRecapPdf'
import { latestSessionMonth } from '../src/lib/yearReview'
import type { AppState } from '../src/types'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(os.homedir(), 'Downloads', 'recap tontine')

function loadState(): AppState {
  const file = path.join(root, 'data', 'tontine.json')
  if (!fs.existsSync(file)) throw new Error(`Données introuvables: ${file}`)
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AppState
}

const state = loadState()
const year =
  state.sessions.reduce((max, s) => Math.max(max, s.year), 0) ||
  new Date().getFullYear()
const asOfMonth = latestSessionMonth(state.sessions, year)
const recaps = computeMemberPotRecaps(
  state.sessions,
  state.members,
  year,
  asOfMonth,
  state.loans || [],
)

fs.mkdirSync(outDir, { recursive: true })

const projet = buildProjetRecapPdf({ year, asOfMonth, recaps })
fs.writeFileSync(path.join(outDir, projet.filename), projet.bytes)
console.log('OK', projet.filename)

for (const recap of recaps) {
  const { filename, bytes } = buildMemberSchedulePdf(recap)
  fs.writeFileSync(path.join(outDir, filename), bytes)
  console.log('OK', filename)
}

console.log(`\n${1 + recaps.length} fichiers → ${outDir}`)
