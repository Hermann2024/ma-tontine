import crypto from 'node:crypto'
import fs from 'node:fs'

const MONTHS_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
]

function ymKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

function money(n, currency = 'EUR') {
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency,
    }).format(n)
  } catch {
    return `${round2(n).toFixed(2)} ${currency}`
  }
}

function displayName(m) {
  return [m.prenom, m.nom].filter(Boolean).join(' ').trim() || m.nom || 'Membre'
}

/**
 * Analyse soigneuse de la situation d'un membre pour le mois courant.
 */
function analyzeMember(member, state, session, settings) {
  const entry =
    (session.entries || []).find((e) => e.memberId === member.id) || {}
  const loans = (state.loans || []).filter((l) => l.memberId === member.id)
  const capitalDu = round2(
    loans.reduce((s, l) => s + Number(l.remainingPrincipal || 0), 0),
  )
  const interetsDus = round2(
    loans.reduce(
      (s, l) =>
        s +
        Math.max(
          0,
          Number(l.currentPeriodInterest || 0) -
            Number(l.currentPeriodInterestPaid || 0),
        ),
      0,
    ),
  )
  const cible = Number(settings.fondAideCible ?? 200)
  const soldeAide = Number(
    (state.aidFundBalances || {})[member.id] ?? cible,
  )
  const aRecompleter = round2(Math.max(0, cible - soldeAide))
  const isPostulant = (session.beneficiaries || []).some(
    (b) => b.memberId === member.id,
  )
  const potRecu = isPostulant
    ? round2(
        Number(
          (session.beneficiaries || []).find((b) => b.memberId === member.id)
            ?.amount || 0,
        ),
      )
    : 0

  const lines = []
  const cotisation = round2(Number(entry.cotisation || 0))
  if (cotisation > 0.009) lines.push({ label: 'Cotisation', amount: cotisation })
  else if (Number(settings.defaultRepas) >= 0) {
    // Pas de cotisation saisie : on signale quand même les défauts utiles
  }
  if (settings.enableRepas !== false) {
    const repas = round2(
      Number(entry.repas || 0) || Number(settings.defaultRepas || 0),
    )
    if (repas > 0.009) lines.push({ label: 'Repas', amount: repas })
  }
  if (settings.enableProjet !== false) {
    const projet = round2(Number(entry.projet || 0))
    if (projet > 0.009) lines.push({ label: 'Projet', amount: projet })
  }
  if (settings.enableFondDeCaisse !== false) {
    const fond = round2(
      Number(entry.fondDeCaisse || 0) ||
        Number(settings.defaultFondDeCaisse || 0),
    )
    if (fond > 0.009) lines.push({ label: 'Fond de caisse', amount: fond })
  }
  if (settings.enableEpargne !== false) {
    const epargne = round2(
      Number(entry.epargne || 0) || Number(settings.defaultEpargne || 0),
    )
    if (epargne > 0.009) lines.push({ label: 'Épargne', amount: epargne })
  }
  const remb = round2(Number(entry.remboursement || 0))
  if (remb > 0.009) lines.push({ label: 'Remboursement capital', amount: remb })
  const rembInt = round2(Number(entry.remboursementInteret || 0))
  if (rembInt > 0.009) {
    lines.push({ label: 'Remboursement intérêts', amount: rembInt })
  } else if (interetsDus > 0.009) {
    lines.push({ label: 'Intérêts d’emprunt dus', amount: interetsDus })
  }
  if (capitalDu > 0.009 && remb <= 0.009) {
    lines.push({ label: 'Capital emprunt encore dû (info)', amount: capitalDu })
  }
  if (settings.enableFondAide !== false && aRecompleter > 0.009) {
    lines.push({ label: 'Recompléter fond d’aide', amount: aRecompleter })
  }

  const total = round2(lines.reduce((s, l) => s + l.amount, 0))
  const currency = settings.currency || 'EUR'
  const monthLabel = `${MONTHS_FR[session.month - 1]} ${session.year}`
  const bodyLines = [
    `Bonjour ${displayName(member)},`,
    '',
    `Rappel de début de mois — réunion du ${session.day} ${monthLabel}.`,
    '',
    'Après analyse de ta situation, voici ce que tu dois apporter :',
  ]
  if (lines.length === 0) {
    bodyLines.push(
      '— Aucun montant encore saisi pour ce mois (le bureau complétera).',
    )
  } else {
    for (const l of lines) {
      bodyLines.push(`• ${l.label} : ${money(l.amount, currency)}`)
    }
    bodyLines.push('', `Total estimé : ${money(total, currency)}`)
  }
  if (isPostulant) {
    bodyLines.push(
      '',
      `Tu es postulant à la cotisation (part : ${money(potRecu, currency)}).`,
    )
  }
  if (capitalDu > 0.009 || interetsDus > 0.009) {
    bodyLines.push(
      '',
      `Emprunts : capital ${money(capitalDu, currency)} · intérêts ${money(interetsDus, currency)}.`,
    )
  }
  bodyLines.push('', 'Ouvre Ma Tontine (appli installée) pour le détail.')

  return {
    id: crypto.randomUUID(),
    memberId: member.id,
    kind: 'monthly_reminder',
    title: `Réunion ${monthLabel} — à apporter`,
    body: bodyLines.join('\n'),
    lines,
    totalToBring: total,
    sessionId: session.id,
    year: session.year,
    month: session.month,
    createdAt: new Date().toISOString(),
    readAt: null,
  }
}

function ensureMonthSession(state, year, month, settings) {
  const sessions = Array.isArray(state.sessions) ? [...state.sessions] : []
  let session = sessions.find((s) => s.year === year && s.month === month)
  if (session) return { sessions, session, created: false }
  const members = Array.isArray(state.members) ? state.members : []
  const day = Math.min(
    Math.max(1, Number(settings.defaultSessionDay || 15) || 15),
    28,
  )
  session = {
    id: crypto.randomUUID(),
    year,
    month,
    day,
    beneficiaries: [],
    bureau: {
      presidentId: null,
      tresorierId: null,
      censeurId: null,
      commissaireId: null,
    },
    entries: members.map((m) => ({
      memberId: m.id,
      cotisation: 0,
      repas: Number(settings.defaultRepas || 0),
      projet: 0,
      fondDeCaisse: Number(settings.defaultFondDeCaisse || 0),
      epargne: Number(settings.defaultEpargne || 0),
      emprunt: 0,
      remboursement: 0,
      remboursementInteret: 0,
    })),
    compteRendu: '',
    closed: false,
    retourEnCaisseUsed: 0,
    retourEnCaisseCredited: 0,
  }
  sessions.push(session)
  return { sessions, session, created: true }
}

function processTenantState(state) {
  const settings = state.settings || {}
  if (settings.enableMonthlyReminders === false) {
    return { changed: false, reason: 'désactivé' }
  }
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const day = now.getDate()
  const runOnDay = Math.max(1, Math.min(28, Number(settings.reminderRunOnDay || 1)))
  const key = ymKey(year, month)
  const engine = state.reminderEngine || {}
  if (day < runOnDay) {
    return { changed: false, reason: `avant le jour ${runOnDay}` }
  }
  if (engine.lastRunYm === key) {
    return { changed: false, reason: `déjà fait ${key}` }
  }

  const members = Array.isArray(state.members) ? state.members : []
  if (members.length === 0) {
    return { changed: false, reason: 'aucun membre' }
  }

  const { sessions, session, created } = ensureMonthSession(
    state,
    year,
    month,
    settings,
  )
  const existing = Array.isArray(state.messages) ? state.messages : []
  const kept = existing.filter(
    (m) =>
      !(m.kind === 'monthly_reminder' && m.year === year && m.month === month),
  )
  const createdMsgs = members.map((m) =>
    analyzeMember(m, state, session, settings),
  )
  const monthLabel = `${MONTHS_FR[month - 1]} ${year}`
  const next = {
    ...state,
    sessions,
    currentSessionId: state.currentSessionId || session.id,
    messages: [...kept, ...createdMsgs],
    reminderEngine: {
      lastRunAt: now.toISOString(),
      lastRunYm: key,
      lastMemberCount: members.length,
      lastLog: `Serveur batch début de mois : ${members.length} message(s) pour ${monthLabel}${created ? ' (séance créée)' : ''}.`,
    },
  }
  return { changed: true, state: next, count: members.length }
}

/**
 * Parcourt tous les tenants et envoie les rappels en début de mois.
 */
export function runServerReminderPass(tenancy) {
  let dirs = []
  try {
    dirs = fs
      .readdirSync(tenancy.tenantsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  } catch (err) {
    console.warn('reminderEngine: lecture tenants impossible', err)
    return { ok: false, processed: 0 }
  }

  let processed = 0
  for (const slug of dirs) {
    try {
      const state = tenancy.readState(slug)
      if (!state) continue
      const result = processTenantState(state)
      if (!result.changed) continue
      tenancy.writeState(slug, result.state)
      processed += 1
      console.log(
        `Rappels mensuels [${slug}] : ${result.count} message(s) envoyés`,
      )
    } catch (err) {
      console.warn(`reminderEngine [${slug}]`, err)
    }
  }
  return { ok: true, processed }
}

export function startReminderEngineScheduler(tenancy) {
  const HOUR = 60 * 60 * 1000
  const run = () => {
    try {
      runServerReminderPass(tenancy)
    } catch (err) {
      console.warn('reminderEngine pass', err)
    }
  }
  // Au démarrage + toutes les heures (début de mois détecté côté date)
  setTimeout(run, 8_000)
  setInterval(run, HOUR)
  console.log('Moteur rappels mensuels : actif (début de chaque mois)')
}
