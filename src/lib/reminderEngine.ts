import {
  MONTHS_FR,
  type AppState,
  type AssociationSettings,
  type InternalMessage,
  type ReminderEngineState,
} from '../types'
import { generateMonthlyReminders } from './memberReminders'
import { normalizeSettings } from './settings'
import { findSessionByYearMonth, createSession } from './finance'

export const EMPTY_REMINDER_ENGINE: ReminderEngineState = {
  lastRunAt: null,
  lastRunYm: null,
  lastMemberCount: 0,
  lastLog: 'Moteur en attente — envoi automatique en début de mois.',
}

export function ymKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function currentYm(now = new Date()): { year: number; month: number; day: number; key: string } {
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const day = now.getDate()
  return { year, month, day, key: ymKey(year, month) }
}

/**
 * Faut-il lancer le moteur batch ce jour-ci ?
 * — début de mois (jour >= runOnDay, typiquement 1)
 * — pas déjà exécuté pour ce mois-ci
 * — rappels activés
 */
export function shouldRunReminderEngine(
  settings: AssociationSettings,
  engine: ReminderEngineState | undefined,
  now = new Date(),
): { run: boolean; reason: string } {
  if (!settings.enableMonthlyReminders) {
    return { run: false, reason: 'Rappels mensuels désactivés dans les paramètres.' }
  }
  const { year, month, day, key } = currentYm(now)
  const runOnDay = Math.max(1, Math.min(28, settings.reminderRunOnDay || 1))
  if (day < runOnDay) {
    return {
      run: false,
      reason: `En attente du ${runOnDay} ${MONTHS_FR[month - 1]} (début de mois).`,
    }
  }
  if (engine?.lastRunYm === key) {
    return {
      run: false,
      reason: `Déjà exécuté pour ${MONTHS_FR[month - 1]} ${year}.`,
    }
  }
  return {
    run: true,
    reason: `Début de mois : analyse des situations pour ${MONTHS_FR[month - 1]} ${year}.`,
  }
}

export type ReminderEngineResult = {
  messages: InternalMessage[]
  sessions: AppState['sessions']
  currentSessionId: string | null
  engine: ReminderEngineState
  ran: boolean
  createdSession: boolean
  log: string
}

/**
 * Moteur batch : examine chaque membre et envoie un message interne détaillé.
 * Crée la séance du mois courant si elle n'existe pas encore.
 */
export function runReminderEngine(
  state: AppState,
  opts: { force?: boolean; now?: Date } = {},
): ReminderEngineResult {
  const now = opts.now ?? new Date()
  const settings = normalizeSettings(state.settings)
  const engine = state.reminderEngine ?? EMPTY_REMINDER_ENGINE
  const check = shouldRunReminderEngine(settings, engine, now)
  if (!opts.force && !check.run) {
    return {
      messages: state.messages ?? [],
      sessions: state.sessions,
      currentSessionId: state.currentSessionId,
      engine,
      ran: false,
      createdSession: false,
      log: check.reason,
    }
  }

  const { year, month, day, key } = currentYm(now)
  let sessions = state.sessions
  let session = findSessionByYearMonth(sessions, year, month)
  let createdSession = false
  let currentSessionId = state.currentSessionId
  if (!session) {
    const dayToUse = Math.min(
      Math.max(1, settings.defaultSessionDay || day),
      28,
    )
    session = createSession(year, month, dayToUse, state.members)
    sessions = [...sessions, session]
    currentSessionId = session.id
    createdSession = true
  }

  const messages = generateMonthlyReminders(
    state.messages ?? [],
    session,
    sessions,
    state.members,
    state.loans,
    state.aidFundBalances,
    settings,
  )
  const count = state.members.length
  const monthLabel = `${MONTHS_FR[month - 1]} ${year}`
  const log = [
    opts.force && !check.run
      ? `Exécution forcée — ${MONTHS_FR[month - 1]} ${year}.`
      : check.reason,
    createdSession ? `Séance ${monthLabel} créée automatiquement.` : null,
    `Situations analysées pour ${count} membre(s).`,
    `Messages internes envoyés pour ${monthLabel}.`,
  ]
    .filter(Boolean)
    .join(' ')

  return {
    messages,
    sessions,
    currentSessionId,
    engine: {
      lastRunAt: now.toISOString(),
      lastRunYm: key,
      lastMemberCount: count,
      lastLog: log,
    },
    ran: true,
    createdSession,
    log,
  }
}
