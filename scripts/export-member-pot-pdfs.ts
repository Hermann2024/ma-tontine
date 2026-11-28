/**
 * Génère le PDF « détail pot » de chaque membre et les envoie par e-mail.
 *
 * Usage :
 *   npx tsx scripts/export-member-pot-pdfs.ts
 *   MAIL_TO=kenzopharell@gmail.com npx tsx scripts/export-member-pot-pdfs.ts
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'
import { buildMemberSchedulePdf } from '../src/lib/memberSchedulePdf'
import { computeMemberPotRecaps } from '../src/lib/potSchedule'
import { latestSessionMonth } from '../src/lib/yearReview'
import type { AppState } from '../src/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outDir = path.join(root, 'exports', 'pots-membres')
const mailTo = (process.env.MAIL_TO || 'kenzopharell@gmail.com').trim()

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

function loadState(): AppState {
  const candidates = [
    path.join(root, 'data', 'tontine.json'),
    path.join(root, 'data', 'tontine-last-good.json'),
  ]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    return JSON.parse(fs.readFileSync(file, 'utf8')) as AppState
  }
  throw new Error('Aucune donnée tontine.json trouvée')
}

async function sendViaSmtp(files: { filename: string; full: string }[]) {
  const host = (process.env.SMTP_HOST || '').trim()
  const user = (process.env.SMTP_USER || '').trim()
  const pass = (process.env.SMTP_PASS || '').trim()
  const from = (process.env.SMTP_FROM || user || '').trim()
  if (!host || !user || !pass || pass.includes('xxxx')) {
    return { ok: false as const, reason: 'SMTP non configuré (.env)' }
  }

  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: ['1', 'true', 'yes'].includes(
      String(process.env.SMTP_SECURE || '').toLowerCase(),
    ),
    auth: { user, pass },
  })

  await transporter.sendMail({
    from: from || user,
    to: mailTo,
    subject: `[Ma Tontine] Détails pot — ${files.length} membres`,
    text: [
      'Bonjour,',
      '',
      `Voici les PDF individuels « détail pot / échéancier » pour les ${files.length} membres.`,
      '',
      'Amis Solidaires — Ma Tontine',
    ].join('\n'),
    attachments: files.map((f) => ({
      filename: f.filename,
      path: f.full,
      contentType: 'application/pdf',
    })),
  })

  return { ok: true as const }
}

async function sendViaMailApp(files: { filename: string; full: string }[]) {
  const { execFileSync } = await import('node:child_process')
  const attachmentLines = files
    .map(
      (f) =>
        `make new attachment with properties {file name:POSIX file "${f.full}"}`,
    )
    .join('\n      ')

  const script = `
tell application "Mail"
  set newMessage to make new outgoing message with properties {subject:"[Ma Tontine] Détails pot — ${files.length} membres", content:"Bonjour,\\n\\nVoici les PDF individuels détail pot / échéancier pour les ${files.length} membres.\\n\\nAmis Solidaires — Ma Tontine\\n", visible:true}
  tell newMessage
    make new to recipient with properties {address:"${mailTo}"}
    ${attachmentLines}
  end tell
  send newMessage
end tell
`
  execFileSync('osascript', ['-e', script], { stdio: 'pipe' })
  return { ok: true as const }
}

async function main() {
  loadDotEnv()
  fs.mkdirSync(outDir, { recursive: true })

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

  const files: { filename: string; full: string }[] = []
  for (const recap of recaps) {
    const { filename, bytes } = buildMemberSchedulePdf(recap)
    const full = path.join(outDir, filename)
    fs.writeFileSync(full, bytes)
    files.push({ filename, full })
    console.log('PDF:', filename)
  }

  console.log(`\n${files.length} PDF écrits dans ${outDir}`)

  const smtp = await sendViaSmtp(files)
  if (smtp.ok) {
    console.log(`E-mail SMTP envoyé à ${mailTo}`)
    return
  }
  console.warn('SMTP indisponible:', smtp.reason)
  console.log('Tentative via Mail.app…')
  try {
    await sendViaMailApp(files)
    console.log(`E-mail Mail.app envoyé à ${mailTo}`)
  } catch (err) {
    console.error(
      'Envoi Mail.app échoué:',
      err instanceof Error ? err.message : err,
    )
    console.error(
      `Les PDF sont prêts dans ${outDir} — configure SMTP_* dans .env pour l’envoi auto.`,
    )
    process.exitCode = 2
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
