import fs from 'node:fs'
import path from 'node:path'
import nodemailer from 'nodemailer'

/**
 * Sauvegarde cloud automatique :
 * - copie JSON vers un dossier synchronisé (Google Drive / OneDrive / iCloud)
 * - envoi e-mail hebdomadaire avec la pièce jointe JSON
 *
 * Config via variables d'environnement (voir .env.example).
 */

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

function envBool(name, fallback = false) {
  const v = process.env[name]
  if (v == null || v === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase())
}

function envInt(name, fallback) {
  const n = Number(process.env[name])
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function cloudBackupConfig() {
  return {
    enabled: envBool('CLOUD_BACKUP_ENABLED', false),
    /** Intervalle minimum entre deux envois réussis (jours) — défaut 7 = hebdo */
    intervalDays: envInt('CLOUD_BACKUP_INTERVAL_DAYS', 7),
    /** Dossier synchronisé cloud (Drive Desktop, OneDrive, etc.) */
    syncDir: (process.env.CLOUD_BACKUP_DIR || '').trim(),
    mail: {
      enabled: envBool('CLOUD_BACKUP_MAIL_ENABLED', false),
      host: (process.env.SMTP_HOST || '').trim(),
      port: envInt('SMTP_PORT', 587),
      secure: envBool('SMTP_SECURE', false),
      user: (process.env.SMTP_USER || '').trim(),
      pass: (process.env.SMTP_PASS || '').trim(),
      from: (process.env.SMTP_FROM || process.env.SMTP_USER || '').trim(),
      to: (process.env.CLOUD_BACKUP_MAIL_TO || process.env.SMTP_USER || '').trim(),
    },
  }
}

function statusPath(dataDir) {
  return path.join(dataDir, 'cloud-backup-status.json')
}

export function readCloudStatus(dataDir) {
  try {
    const file = statusPath(dataDir)
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function writeCloudStatus(dataDir, status) {
  const file = statusPath(dataDir)
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(status, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

function describeConfig(cfg) {
  return {
    enabled: cfg.enabled,
    intervalDays: cfg.intervalDays,
    syncDirConfigured: Boolean(cfg.syncDir),
    syncDir: cfg.syncDir || null,
    mailConfigured: Boolean(
      cfg.mail.enabled && cfg.mail.host && cfg.mail.user && cfg.mail.pass && cfg.mail.to,
    ),
    mailTo: cfg.mail.enabled ? cfg.mail.to || null : null,
  }
}

export function getCloudBackupPublicStatus(dataDir) {
  const cfg = cloudBackupConfig()
  const last = readCloudStatus(dataDir)
  const nextDueAt =
    last?.ok && last?.at
      ? new Date(
          new Date(last.at).getTime() + cfg.intervalDays * DAY_MS,
        ).toISOString()
      : null
  return {
    ...describeConfig(cfg),
    last,
    nextDueAt,
    dueNow: isCloudBackupDue(dataDir, cfg),
  }
}

function isCloudBackupDue(dataDir, cfg = cloudBackupConfig()) {
  if (!cfg.enabled) return false
  const channelsOk =
    Boolean(cfg.syncDir) ||
    Boolean(
      cfg.mail.enabled && cfg.mail.host && cfg.mail.user && cfg.mail.pass && cfg.mail.to,
    )
  if (!channelsOk) return false
  const last = readCloudStatus(dataDir)
  if (!last?.ok || !last?.at) return true
  const age = Date.now() - new Date(last.at).getTime()
  return age >= cfg.intervalDays * DAY_MS
}

async function sendMailBackup(cfg, { filename, content, bytes, weight }) {
  const transporter = nodemailer.createTransport({
    host: cfg.mail.host,
    port: cfg.mail.port,
    secure: cfg.mail.secure,
    auth: {
      user: cfg.mail.user,
      pass: cfg.mail.pass,
    },
  })

  await transporter.sendMail({
    from: cfg.mail.from || cfg.mail.user,
    to: cfg.mail.to,
    subject: `[Ma Tontine] Sauvegarde ${filename}`,
    text: [
      'Sauvegarde automatique Ma Tontine — Amis Solidaires',
      '',
      `Fichier : ${filename}`,
      `Taille : ${bytes} octets`,
      `Poids métier : ${weight}`,
      `Date : ${new Date().toISOString()}`,
      '',
      'Conserve cette pièce jointe (Drive / e-mail).',
      'Pour restaurer : Importer sauvegarde dans l’app.',
    ].join('\n'),
    attachments: [
      {
        filename,
        content,
        contentType: 'application/json; charset=utf-8',
      },
    ],
  })
}

/**
 * Exécute une sauvegarde cloud (dossier sync et/ou e-mail).
 * @param {{ dataDir: string, dataFile: string, force?: boolean, stateWeight: (s: unknown) => { weight: number } }} opts
 */
export async function runCloudBackup(opts) {
  const { dataDir, dataFile, force = false, stateWeight } = opts
  const cfg = cloudBackupConfig()

  if (!cfg.enabled && !force) {
    return {
      ok: false,
      skipped: true,
      reason: 'CLOUD_BACKUP_ENABLED=false',
      status: getCloudBackupPublicStatus(dataDir),
    }
  }

  if (!force && !isCloudBackupDue(dataDir, cfg)) {
    return {
      ok: true,
      skipped: true,
      reason: 'Pas encore due (intervalle hebdo)',
      status: getCloudBackupPublicStatus(dataDir),
    }
  }

  if (!fs.existsSync(dataFile)) {
    return { ok: false, error: 'Fichier de données introuvable', status: getCloudBackupPublicStatus(dataDir) }
  }

  const raw = fs.readFileSync(dataFile, 'utf8')
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'JSON invalide', status: getCloudBackupPublicStatus(dataDir) }
  }

  const weight = stateWeight(parsed).weight
  const stamp = new Date().toISOString().slice(0, 10)
  const filename = `ma-tontine-sauvegarde-${stamp}.json`
  const results = { folder: null, mail: null }

  // 1) Dossier cloud synchronisé
  if (cfg.syncDir) {
    try {
      fs.mkdirSync(cfg.syncDir, { recursive: true })
      const dest = path.join(cfg.syncDir, filename)
      const weekly = path.join(cfg.syncDir, 'ma-tontine-latest.json')
      fs.writeFileSync(dest, raw, 'utf8')
      fs.writeFileSync(weekly, raw, 'utf8')
      results.folder = { ok: true, dest, latest: weekly }
    } catch (err) {
      results.folder = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  // 2) E-mail
  const mailReady =
    cfg.mail.enabled &&
    cfg.mail.host &&
    cfg.mail.user &&
    cfg.mail.pass &&
    cfg.mail.to
  if (mailReady) {
    try {
      await sendMailBackup(cfg, {
        filename,
        content: raw,
        bytes: Buffer.byteLength(raw, 'utf8'),
        weight,
      })
      results.mail = { ok: true, to: cfg.mail.to }
    } catch (err) {
      results.mail = {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  } else if (cfg.mail.enabled) {
    results.mail = {
      ok: false,
      error: 'SMTP incomplet (SMTP_HOST / USER / PASS / CLOUD_BACKUP_MAIL_TO)',
    }
  }

  const anyOk = Boolean(results.folder?.ok || results.mail?.ok)
  const status = {
    ok: anyOk,
    at: new Date().toISOString(),
    filename,
    weight,
    bytes: Buffer.byteLength(raw, 'utf8'),
    results,
    forced: force,
  }
  writeCloudStatus(dataDir, status)

  return {
    ok: anyOk,
    skipped: false,
    filename,
    results,
    status: getCloudBackupPublicStatus(dataDir),
    error: anyOk
      ? undefined
      : 'Aucun canal cloud n’a réussi (configure CLOUD_BACKUP_DIR et/ou SMTP)',
  }
}

/** Vérifie périodiquement si une sauvegarde hebdo est due. */
export function startCloudBackupScheduler({ dataDir, dataFile, stateWeight }) {
  const tick = async () => {
    const cfg = cloudBackupConfig()
    if (!cfg.enabled) return
    if (!isCloudBackupDue(dataDir, cfg)) return
    try {
      const result = await runCloudBackup({
        dataDir,
        dataFile,
        force: false,
        stateWeight,
      })
      if (result.skipped) return
      if (result.ok) {
        console.log('Sauvegarde cloud OK:', result.filename, result.results)
      } else {
        console.warn('Sauvegarde cloud échouée:', result.error, result.results)
      }
    } catch (err) {
      console.error('Sauvegarde cloud — erreur planificateur:', err)
    }
  }

  // Premier check après 45 s (laisse l’API démarrer), puis toutes les heures
  setTimeout(() => {
    void tick()
  }, 45_000)
  setInterval(() => {
    void tick()
  }, HOUR_MS)

  const cfg = cloudBackupConfig()
  console.log(
    'Sauvegarde cloud :',
    cfg.enabled ? `activée (tous les ${cfg.intervalDays} j)` : 'désactivée',
  )
  if (cfg.syncDir) console.log('  → dossier sync :', cfg.syncDir)
  if (cfg.mail.enabled) console.log('  → e-mail vers :', cfg.mail.to || '(non configuré)')
}
