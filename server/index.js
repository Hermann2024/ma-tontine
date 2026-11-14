import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data')
const DATA_FILE = path.join(DATA_DIR, 'tontine.json')
const PORT = Number(process.env.PORT || 3000)
const distDir = path.join(root, 'dist')

fs.mkdirSync(DATA_DIR, { recursive: true })

function readState() {
  try {
    if (!fs.existsSync(DATA_FILE)) return null
    const raw = fs.readFileSync(DATA_FILE, 'utf8')
    return JSON.parse(raw)
  } catch (err) {
    console.error('Lecture données impossible:', err)
    return null
  }
}

function writeState(state) {
  const tmp = `${DATA_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, DATA_FILE)
}

const app = express()
app.use(express.json({ limit: '10mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, storage: DATA_FILE })
})

app.get('/api/state', (_req, res) => {
  const state = readState()
  res.json({ state })
})

app.put('/api/state', (req, res) => {
  const state = req.body
  if (!state || typeof state !== 'object') {
    res.status(400).json({ error: 'État invalide' })
    return
  }
  try {
    writeState(state)
    res.json({ ok: true })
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
  console.log(`Ma Tontine — API + données Docker sur :${PORT}`)
  console.log(`Fichier : ${DATA_FILE}`)
})
