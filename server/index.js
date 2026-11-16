import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data')
const DATA_FILE = path.join(DATA_DIR, 'tontine.json')
const LAST_GOOD_FILE = path.join(DATA_DIR, 'tontine-last-good.json')
const BACKUP_DIR = path.join(DATA_DIR, 'backups')
const PORT = Number(process.env.PORT || 3000)
const distDir = path.join(root, 'dist')
const MAX_AUTO_BACKUPS = 40
const MAX_DAILY_BACKUPS = 30
const AUTO_BACKUP_MIN_MS = 10 * 60 * 1000

fs.mkdirSync(DATA_DIR, { recursive: true })
fs.mkdirSync(BACKUP_DIR, { recursive: true })

function readStateFrom(file) {
  try {
    if (!fs.existsSync(file)) return null
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    console.error('Lecture impossible:', file, err)
    return null
  }
}

function readState() {
  return readStateFrom(DATA_FILE)
}

/** Poids métier : évite d’écraser une base remplie par un état quasi vide */
function stateWeight(state) {
  if (!state || typeof state !== 'object') return { sessions: 0, loans: 0, weight: 0 }
  const sessions = Array.isArray(state.sessions) ? state.sessions : []
  const loans = Array.isArray(state.loans) ? state.loans : []
  let weight = 0
  for (const s of sessions) {
    const entries = Array.isArray(s.entries) ? s.entries : []
    for (const e of entries) {
      weight += Number(e.cotisation || 0)
      weight += Number(e.emprunt || 0)
      weight += Number(e.remboursement || 0)
      weight += Number(e.epargne || 0)
    }
    const bens = Array.isArray(s.beneficiaries) ? s.beneficiaries : []
    for (const b of bens) weight += Number(b.amount || 0)
    weight += Number(s.retourEnCaisseCredited || 0)
    weight += Number(s.retourEnCaisseUsed || 0)
  }
  weight += loans.length * 500
  weight += sessions.length * 50
  return { sessions: sessions.length, loans: loans.length, weight: Math.round(weight) }
}

function listBackupFiles(prefix) {
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
}

function rotateByPrefix(prefix, maxKeep) {
  const files = listBackupFiles(prefix)
  while (files.length >= maxKeep) {
    const oldest = files.shift()
    if (oldest) fs.unlinkSync(path.join(BACKUP_DIR, oldest))
  }
}

function copyToBackup(name) {
  if (!fs.existsSync(DATA_FILE)) return null
  const dest = path.join(BACKUP_DIR, name)
  fs.copyFileSync(DATA_FILE, dest)
  return dest
}

function latestAutoBackupMtime() {
  const files = listBackupFiles('tontine-').filter((f) => f.includes('-auto.json'))
  if (files.length === 0) return 0
  const latest = files[files.length - 1]
  return fs.statSync(path.join(BACKUP_DIR, latest)).mtimeMs
}

function backupCurrent(reason = 'auto') {
  if (!fs.existsSync(DATA_FILE)) return null

  const day = new Date().toISOString().slice(0, 10)
  const dailyName = `tontine-daily-${day}.json`
  if (!fs.existsSync(path.join(BACKUP_DIR, dailyName))) {
    rotateByPrefix('tontine-daily-', MAX_DAILY_BACKUPS)
    copyToBackup(dailyName)
  }

  if (reason === 'auto') {
    const age = Date.now() - latestAutoBackupMtime()
    if (age < AUTO_BACKUP_MIN_MS) return null
  }

  rotateByPrefix('tontine-', MAX_AUTO_BACKUPS)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  return copyToBackup(`tontine-${stamp}-${reason}.json`)
}

function updateLastGood(state) {
  const nextW = stateWeight(state)
  if (nextW.weight < 100) return
  const prev = readStateFrom(LAST_GOOD_FILE)
  const prevW = stateWeight(prev)
  // Ne remplace last-good que si on ne perd pas de contenu
  if (prev && prevW.weight > 0 && nextW.weight < prevW.weight * 0.9) {
    console.warn('last-good conservé (nouvel état plus léger)', { prevW, nextW })
    return
  }
  const tmp = `${LAST_GOOD_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, LAST_GOOD_FILE)
}

function writeState(state) {
  const tmp = `${DATA_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, DATA_FILE)
}

const app = express()
app.use(express.json({ limit: '10mb' }))

app.get('/api/health', (_req, res) => {
  const current = readState()
  const lastGood = readStateFrom(LAST_GOOD_FILE)
  const w = stateWeight(current)
  const lg = stateWeight(lastGood)
  res.json({
    ok: true,
    storage: DATA_FILE,
    backups: BACKUP_DIR,
    sessions: w.sessions,
    loans: w.loans,
    weight: w.weight,
    lastGoodWeight: lg.weight,
  })
})

app.get('/api/state', (_req, res) => {
  const state = readState()
  res.json({ state, weight: stateWeight(state) })
})

app.get('/api/backup/export', (_req, res) => {
  const state = readState()
  if (!state) {
    res.status(404).json({ error: 'Aucune donnée' })
    return
  }
  const stamp = new Date().toISOString().slice(0, 10)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="ma-tontine-sauvegarde-${stamp}.json"`,
  )
  res.send(JSON.stringify(state, null, 2))
})

app.get('/api/backup/list', (_req, res) => {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('tontine-') && f.endsWith('.json'))
    .sort()
    .reverse()
    .map((name) => {
      const full = path.join(BACKUP_DIR, name)
      const st = fs.statSync(full)
      return { name, bytes: st.size, mtime: st.mtime.toISOString() }
    })
  const lastGood = fs.existsSync(LAST_GOOD_FILE)
    ? {
        name: 'tontine-last-good.json',
        bytes: fs.statSync(LAST_GOOD_FILE).size,
        mtime: fs.statSync(LAST_GOOD_FILE).mtime.toISOString(),
        kind: 'last-good',
      }
    : null
  res.json({ backups: files, lastGood })
})

app.post('/api/backup/restore', (req, res) => {
  const name = req.body?.name
  if (!name || typeof name !== 'string' || name.includes('..') || name.includes('/') || name.includes('\\')) {
    res.status(400).json({ error: 'Nom de sauvegarde invalide' })
    return
  }

  let full
  if (name === 'tontine-last-good.json') {
    full = LAST_GOOD_FILE
  } else {
    full = path.join(BACKUP_DIR, name)
  }

  if (!fs.existsSync(full)) {
    res.status(404).json({ error: 'Sauvegarde introuvable' })
    return
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8'))
    backupCurrent('before-restore')
    writeState(parsed)
    updateLastGood(parsed)
    res.json({ ok: true, restored: name })
  } catch (err) {
    console.error('Restauration impossible:', err)
    res.status(500).json({ error: 'Restauration impossible' })
  }
})

app.put('/api/state', (req, res) => {
  const state = req.body
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    res.status(400).json({ error: 'État invalide' })
    return
  }
  const next = state.sessions ? state : state.state
  if (!next || typeof next !== 'object' || !Array.isArray(next.sessions)) {
    res.status(400).json({ error: 'État invalide (sessions manquantes)' })
    return
  }

  const force = req.query.force === '1' || req.query.force === 'true'
  const current = readState()
  const lastGood = readStateFrom(LAST_GOOD_FILE)
  const before = stateWeight(current)
  const after = stateWeight(next)
  const lastGoodW = stateWeight(lastGood)

  // Protection anti-écrasement vs fichier courant
  if (
    !force &&
    before.weight > 1000 &&
    after.weight < before.weight * 0.5
  ) {
    console.warn('Sauvegarde refusée (anti-écrasement)', { before, after })
    res.status(409).json({
      error:
        'Sauvegarde refusée : les nouvelles données semblent beaucoup plus vides. Exporte une copie avant de forcer.',
      before,
      after,
    })
    return
  }

  // Protection aussi vs last-good (même si le fichier courant a déjà été abîmé)
  if (
    !force &&
    lastGoodW.weight > 1000 &&
    after.weight < lastGoodW.weight * 0.5
  ) {
    console.warn('Sauvegarde refusée (vs last-good)', { lastGoodW, after })
    res.status(409).json({
      error:
        'Sauvegarde refusée : une meilleure copie existe déjà (last-good). Restaure-la ou exporte avant de forcer.',
      before: lastGoodW,
      after,
    })
    return
  }

  try {
    if (current) backupCurrent('auto')
    writeState(next)
    updateLastGood(next)
    res.json({ ok: true, weight: after.weight, sessions: after.sessions })
  } catch (err) {
    console.error('Écriture données impossible:', err)
    res.status(500).json({ error: 'Impossible d’enregistrer' })
  }
})

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Ma Tontine — API + données sur :${PORT}`)
  console.log(`Fichier : ${DATA_FILE}`)
  console.log(`Last-good : ${LAST_GOOD_FILE}`)
  console.log(`Sauvegardes : ${BACKUP_DIR}`)
})
