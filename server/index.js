import express from 'express'
import cookieParser from 'cookie-parser'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  getCloudBackupPublicStatus,
  runCloudBackup,
  startCloudBackupScheduler,
} from './cloudBackup.js'
import { codesMatch } from './accessCodes.js'
import { filterStateForMember } from './memberState.js'
import { createRegistry } from './registry.js'
import { startReminderEngineScheduler } from './reminderEngine.js'
import { createTenancy } from './tenancy.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

function loadDotEnv() {
  const envPath = path.join(root, '.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    if (!key || process.env[key] != null) continue
    let val = trimmed.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    process.env[key] = val
  }
}
loadDotEnv()

const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data')
const PORT = Number(process.env.PORT || 3000)
const distDir = path.join(root, 'dist')
const COOKIE_NAME = 'mt_session'
const MAX_AUTO_BACKUPS = 40
const MAX_DAILY_BACKUPS = 30
const AUTO_BACKUP_MIN_MS = 10 * 60 * 1000

const OWNER_EMAIL =
  process.env.SAAS_OWNER_EMAIL || 'admin@amis-solidaires.local'
const OWNER_PASSWORD = process.env.SAAS_OWNER_PASSWORD || 'AmisSolidaires2026!'
const OWNER_NAME = process.env.SAAS_OWNER_NAME || 'Administrateur'

fs.mkdirSync(DATA_DIR, { recursive: true })

const registry = createRegistry(DATA_DIR)
const tenancy = createTenancy(DATA_DIR)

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

/** Bootstrap : migrate legacy JSON + seed owner Amis Solidaires */
async function bootstrapSaas() {
  const mig = tenancy.migrateLegacyIfNeeded(registry)
  const owner = await registry.ensureOwnerUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    name: OWNER_NAME,
  })
  registry.ensureTenantRecord({
    slug: 'amis-solidaires',
    name: 'Amis Solidaires',
    ownerUserId: owner.id,
  })
  if (mig.migrated) {
    console.log('Migration SaaS OK → tenant amis-solidaires', mig.migrationDir)
  }
  console.log(`Compte owner seed : ${OWNER_EMAIL}`)
}

const loginAttempts = new Map()
function rateLimitLogin(ip) {
  const now = Date.now()
  const row = loginAttempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 }
  if (now > row.resetAt) {
    row.count = 0
    row.resetAt = now + 15 * 60 * 1000
  }
  row.count += 1
  loginAttempts.set(ip, row)
  return row.count <= 30
}

function backupTenant(slug, reason = 'auto') {
  const file = tenancy.stateFile(slug)
  if (!fs.existsSync(file)) return null
  const dir = tenancy.backupDir(slug)
  fs.mkdirSync(dir, { recursive: true })

  const day = new Date().toISOString().slice(0, 10)
  const dailyName = `tontine-daily-${day}.json`
  const dailyPath = path.join(dir, dailyName)
  if (!fs.existsSync(dailyPath)) {
    const dailies = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('tontine-daily-'))
      .sort()
    while (dailies.length >= MAX_DAILY_BACKUPS) {
      const oldest = dailies.shift()
      if (oldest) fs.unlinkSync(path.join(dir, oldest))
    }
    fs.copyFileSync(file, dailyPath)
  }

  if (reason === 'auto') {
    const autos = fs
      .readdirSync(dir)
      .filter((f) => f.includes('-auto.json'))
      .sort()
    const latest = autos[autos.length - 1]
    if (latest) {
      const age = Date.now() - fs.statSync(path.join(dir, latest)).mtimeMs
      if (age < AUTO_BACKUP_MIN_MS) return null
    }
  }

  const autos = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('tontine-') && f.endsWith('.json') && !f.includes('daily'))
    .sort()
  while (autos.length >= MAX_AUTO_BACKUPS) {
    const oldest = autos.shift()
    if (oldest) fs.unlinkSync(path.join(dir, oldest))
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = path.join(dir, `tontine-${stamp}-${reason}.json`)
  fs.copyFileSync(file, dest)
  return dest
}

const app = express()
if (process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}
app.use(express.json({ limit: '10mb' }))
app.use(cookieParser())

function readSession(req) {
  const token = req.cookies?.[COOKIE_NAME]
  return registry.getSession(token)
}

function requireAuth(req, res, next) {
  const auth = readSession(req)
  if (!auth) {
    res.status(401).json({ error: 'Connexion requise' })
    return
  }
  req.user = auth.user
  req.sessionToken = auth.session.token
  next()
}

function requireTenantAccess(req, res, next) {
  const slug = req.params.slug
  const tenant = registry.findTenantBySlug(slug)
  if (!tenant) {
    res.status(404).json({ error: 'Association introuvable' })
    return
  }
  const membership = registry.membershipFor(req.user.id, tenant.id)
  if (!membership) {
    res.status(403).json({ error: 'Accès refusé à cette association' })
    return
  }
  req.tenant = tenant
  req.membership = membership
  req.subscription = registry.subscriptionFor(tenant.id)
  next()
}

function requireBureauRole(req, res, next) {
  if (req.membership?.role === 'member') {
    res.status(403).json({ error: 'Réservé au bureau' })
    return
  }
  next()
}

app.get('/api/health', (_req, res) => {
  const tenant = registry.findTenantBySlug('amis-solidaires')
  const state = tenant ? tenancy.readState(tenant.slug) : null
  const w = stateWeight(state)
  res.json({
    ok: true,
    saas: true,
    storage: DATA_DIR,
    tenant: tenant?.slug || null,
    sessions: w.sessions,
    loans: w.loans,
    weight: w.weight,
  })
})

app.get('/api/plans', (_req, res) => {
  res.json({ plans: registry.listPlans() })
})

app.post('/api/auth/register', async (req, res) => {
  try {
    const result = await registry.register({
      email: req.body?.email,
      password: req.body?.password,
      name: req.body?.name,
      associationName: req.body?.associationName,
    })
    tenancy.ensureTenantDirs(result.tenant.slug)
    const fresh = tenancy.withSettings(
      {
        members: [],
        sessions: [],
        loans: [],
        yearSettlements: [],
        aidFundBalances: {},
        aidEvents: [],
        retourEnCaisseBalance: 0,
        currentSessionId: null,
        messages: [],
        revision: 0,
        settings: {
          ...tenancy.DEFAULT_SETTINGS,
          associationName: result.tenant.name,
        },
      },
      result.tenant.name,
    )
    // Empty tenant gets a minimal boot state only if no file
    if (!tenancy.readState(result.tenant.slug)) {
      tenancy.writeState(result.tenant.slug, fresh)
    }
    const session = registry.createSession(result.user.id)
    res.cookie(COOKIE_NAME, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: '/',
    })
    res.json({
      ok: true,
      user: result.user,
      tenants: registry.tenantsForUser(result.user.id),
    })
  } catch (err) {
    res.status(err.status || 500).json({
      error: err instanceof Error ? err.message : 'Inscription impossible',
    })
  }
})

app.post('/api/auth/register-member', async (req, res) => {
  try {
    const slug = String(req.body?.tenantSlug || '').trim().toLowerCase()
    const result = await registry.registerMember({
      email: req.body?.email,
      password: req.body?.password,
      name: req.body?.name,
      tenantSlug: slug,
      memberAccessCode: req.body?.memberAccessCode,
      findMemberByAccessCode: (code) => {
        const state = tenancy.readState(slug)
        const members = state?.members || []
        return (
          members.find((m) => codesMatch(code, m.accessCode || '')) || null
        )
      },
    })
    const session = registry.createSession(result.user.id)
    res.cookie(COOKIE_NAME, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: '/',
    })
    res.json({
      ok: true,
      user: result.user,
      tenants: registry.tenantsForUser(result.user.id),
    })
  } catch (err) {
    res.status(err.status || 500).json({
      error:
        err instanceof Error ? err.message : 'Inscription membre impossible',
    })
  }
})

app.post('/api/auth/login', async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  if (!rateLimitLogin(ip)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie plus tard.' })
    return
  }
  try {
    const user = await registry.verifyLogin(req.body?.email, req.body?.password)
    const session = registry.createSession(user.id)
    res.cookie(COOKIE_NAME, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 30,
      path: '/',
    })
    res.json({
      ok: true,
      user,
      tenants: registry.tenantsForUser(user.id),
    })
  } catch (err) {
    res.status(err.status || 500).json({
      error: err instanceof Error ? err.message : 'Connexion impossible',
    })
  }
})

app.post('/api/auth/logout', (req, res) => {
  const token = req.cookies?.[COOKIE_NAME]
  if (token) registry.destroySession(token)
  res.clearCookie(COOKIE_NAME, { path: '/' })
  res.json({ ok: true })
})

app.get('/api/auth/me', (req, res) => {
  const auth = readSession(req)
  if (!auth) {
    res.status(401).json({ error: 'Non connecté' })
    return
  }
  res.json({
    user: auth.user,
    tenants: registry.tenantsForUser(auth.user.id),
  })
})

app.get(
  '/api/tenants/:slug/state',
  requireAuth,
  requireTenantAccess,
  (req, res) => {
    let state = tenancy.withSettings(
      tenancy.readState(req.tenant.slug),
      req.tenant.name,
    )
    if (req.membership.role === 'member' && req.membership.memberRecordId) {
      state = filterStateForMember(state, req.membership.memberRecordId)
    }
    res.json({
      state,
      weight: stateWeight(state),
      tenant: {
        ...registry.publicTenant(req.tenant, req.subscription),
        role: req.membership.role,
        memberRecordId: req.membership.memberRecordId || null,
      },
    })
  },
)

app.put(
  '/api/tenants/:slug/state',
  requireAuth,
  requireTenantAccess,
  (req, res) => {
    if (req.membership.role === 'viewer' || req.membership.role === 'member') {
      res.status(403).json({ error: 'Lecture seule' })
      return
    }
    const body = req.body
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'État invalide' })
      return
    }
    const next = body.sessions ? body : body.state
    if (!next || typeof next !== 'object' || !Array.isArray(next.sessions)) {
      res.status(400).json({ error: 'État invalide (sessions manquantes)' })
      return
    }

    const force = req.query.force === '1' || req.query.force === 'true'
    const current = tenancy.readState(req.tenant.slug)
    const lastGood = tenancy.readJson(tenancy.lastGoodFile(req.tenant.slug))
    const before = stateWeight(current)
    const after = stateWeight(next)
    const lastGoodW = stateWeight(lastGood)
    const serverRev = Number(current?.revision || 0)
    const clientRev = Number(next.revision || 0)

    if (!force && current && clientRev < serverRev) {
      res.status(409).json({
        error:
          'Sauvegarde refusée : une version plus récente existe déjà. Recharge la page.',
        clientRev,
        serverRev,
        before,
        after,
      })
      return
    }
    if (!force && before.weight > 1000 && after.weight < before.weight * 0.5) {
      res.status(409).json({
        error:
          'Sauvegarde refusée : les nouvelles données semblent beaucoup plus vides.',
        before,
        after,
      })
      return
    }
    if (
      !force &&
      lastGoodW.weight > 1000 &&
      after.weight < lastGoodW.weight * 0.5
    ) {
      res.status(409).json({
        error:
          'Sauvegarde refusée : une meilleure copie existe déjà (last-good).',
        before: lastGoodW,
        after,
      })
      return
    }

    try {
      if (current) backupTenant(req.tenant.slug, 'auto')
      const revision = Math.max(serverRev, clientRev) + 1
      const stamped = tenancy.withSettings(
        { ...next, revision },
        req.tenant.name,
      )
      tenancy.writeState(req.tenant.slug, stamped)
      tenancy.updateLastGood(req.tenant.slug, stamped, stateWeight)
      const finalW = stateWeight(stamped)
      res.json({
        ok: true,
        weight: finalW.weight,
        sessions: finalW.sessions,
        revision,
      })
    } catch (err) {
      console.error('Écriture tenant impossible:', err)
      res.status(500).json({ error: 'Impossible d’enregistrer' })
    }
  },
)

app.get(
  '/api/tenants/:slug/billing',
  requireAuth,
  requireTenantAccess,
  (req, res) => {
    res.json({
      tenant: registry.publicTenant(req.tenant, req.subscription),
      subscription: req.subscription,
      plans: registry.listPlans(),
      role: req.membership.role,
    })
  },
)

app.post(
  '/api/tenants/:slug/billing/activate',
  requireAuth,
  requireTenantAccess,
  (req, res) => {
    if (!['owner', 'admin'].includes(req.membership.role)) {
      res.status(403).json({ error: 'Réservé aux administrateurs' })
      return
    }
    const plan = String(req.body?.plan || 'standard')
    if (!['trial', 'standard', 'pro'].includes(plan)) {
      res.status(400).json({ error: 'Formule inconnue' })
      return
    }
    const sub = registry.setSubscription(req.tenant.id, {
      plan,
      status: plan === 'trial' ? 'trialing' : 'active',
    })
    res.json({ ok: true, subscription: sub })
  },
)

app.get(
  '/api/tenants/:slug/backup/list',
  requireAuth,
  requireTenantAccess,
  requireBureauRole,
  (req, res) => {
    const dir = tenancy.backupDir(req.tenant.slug)
    fs.mkdirSync(dir, { recursive: true })
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('tontine-') && f.endsWith('.json'))
      .sort()
      .reverse()
      .map((name) => {
        const full = path.join(dir, name)
        const st = fs.statSync(full)
        return { name, bytes: st.size, mtime: st.mtime.toISOString() }
      })
    const lg = tenancy.lastGoodFile(req.tenant.slug)
    const lastGood = fs.existsSync(lg)
      ? {
          name: 'tontine-last-good.json',
          bytes: fs.statSync(lg).size,
          mtime: fs.statSync(lg).mtime.toISOString(),
          kind: 'last-good',
        }
      : null
    res.json({ backups: files, lastGood })
  },
)

app.post(
  '/api/tenants/:slug/backup/restore',
  requireAuth,
  requireTenantAccess,
  requireBureauRole,
  (req, res) => {
    if (!['owner', 'admin'].includes(req.membership.role)) {
      res.status(403).json({ error: 'Réservé aux administrateurs' })
      return
    }
    const name = req.body?.name
    if (
      !name ||
      typeof name !== 'string' ||
      name.includes('..') ||
      name.includes('/') ||
      name.includes('\\')
    ) {
      res.status(400).json({ error: 'Nom de sauvegarde invalide' })
      return
    }
    let full
    if (name === 'tontine-last-good.json') {
      full = tenancy.lastGoodFile(req.tenant.slug)
    } else {
      full = path.join(tenancy.backupDir(req.tenant.slug), name)
    }
    if (!fs.existsSync(full)) {
      res.status(404).json({ error: 'Sauvegarde introuvable' })
      return
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'))
      backupTenant(req.tenant.slug, 'before-restore')
      const stamped = tenancy.withSettings(parsed, req.tenant.name)
      tenancy.writeState(req.tenant.slug, stamped)
      tenancy.updateLastGood(req.tenant.slug, stamped, stateWeight)
      res.json({ ok: true, restored: name })
    } catch (err) {
      console.error('Restauration impossible:', err)
      res.status(500).json({ error: 'Restauration impossible' })
    }
  },
)

app.get(
  '/api/tenants/:slug/backup/export',
  requireAuth,
  requireTenantAccess,
  requireBureauRole,
  (req, res) => {
    const state = tenancy.readState(req.tenant.slug)
    if (!state) {
      res.status(404).json({ error: 'Aucune donnée' })
      return
    }
    const stamp = new Date().toISOString().slice(0, 10)
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ma-tontine-${req.tenant.slug}-${stamp}.json"`,
    )
    res.send(JSON.stringify(state, null, 2))
  },
)

app.get(
  '/api/tenants/:slug/backup/cloud/status',
  requireAuth,
  requireTenantAccess,
  requireBureauRole,
  (_req, res) => {
    res.json(getCloudBackupPublicStatus(DATA_DIR))
  },
)

app.post(
  '/api/tenants/:slug/backup/cloud/run',
  requireAuth,
  requireTenantAccess,
  requireBureauRole,
  async (req, res) => {
    try {
      const force = req.query.force === '1' || req.body?.force === true
      const result = await runCloudBackup({
        dataDir: DATA_DIR,
        dataFile: tenancy.stateFile(req.tenant.slug),
        force,
        stateWeight,
      })
      const code = result.ok || result.skipped ? 200 : 502
      res.status(code).json(result)
    } catch (err) {
      console.error('Sauvegarde cloud impossible:', err)
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Sauvegarde cloud impossible',
      })
    }
  },
)

// Compat lecture seule dépréciée (redirige vers tenant legacy si cookie présent)
app.get('/api/state', requireAuth, (req, res) => {
  const tenants = registry.tenantsForUser(req.user.id)
  const slug = tenants[0]?.slug || 'amis-solidaires'
  const state = tenancy.withSettings(tenancy.readState(slug), tenants[0]?.name)
  res.json({ state, weight: stateWeight(state), tenantSlug: slug })
})

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

await bootstrapSaas()

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Ma Tontine SaaS — API sur :${PORT}`)
  console.log(`DATA_DIR : ${DATA_DIR}`)
  const file = tenancy.stateFile('amis-solidaires')
  console.log(`Tenant amis-solidaires : ${file}`)
  startCloudBackupScheduler({
    dataDir: DATA_DIR,
    dataFile: file,
    stateWeight,
  })
  startReminderEngineScheduler(tenancy)
})
