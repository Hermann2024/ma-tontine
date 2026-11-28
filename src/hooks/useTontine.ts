import { useEffect, useRef, useReducer, useState } from 'react'
import {
  applyDeuil,
  applyNaissance,
  defaultAidBalances,
  ensureAidBalances,
  normalizeAidEvent,
  replenishAidFund,
} from '../lib/aidFund'
import {
  normalizeSessionBeneficiaries,
  setBeneficiaryAmountInList,
  toggleBeneficiaryList,
  withNormalizedBeneficiaries,
} from '../lib/beneficiaries'
import {
  accrueLoansToDate,
  loanRulesFromSettings,
  createSession,
  dedupeSessionsByMonth,
  emptyEntry,
  findSessionByYearMonth,
  latestSessionAsOfDate,
  normalizeLoan,
  round2,
  sessionDateIso,
  sessionTotals,
  syncBorrowForSession,
  syncInterestRepaymentForSession,
  syncRepaymentForSession,
} from '../lib/finance'
import {
  createFixedMembers,
  emptyProfileFields,
  normalizeMember,
  normalizePoste,
  toMemberName,
} from '../lib/members'
import {
  applyRetourCoversToSessions,
  availableRetourToUse,
  computeRetourEnCaisseBalance,
  sessionRetourLeftover,
} from '../lib/retourEnCaisse'
import {
  loadLocalMirror,
  loadState,
  saveLocalMirror,
  saveState,
  stateWeight,
  uid,
} from '../lib/storage'
import { getActiveTenantSlug } from '../lib/auth'
import { generateMonthlyReminders } from '../lib/memberReminders'
import { generateSessionCloseReports } from '../lib/sessionCloseReport'
import {
  EMPTY_REMINDER_ENGINE,
  runReminderEngine,
} from '../lib/reminderEngine'
import { normalizeSettings, settingsFromState } from '../lib/settings'
import type {
  AidEvent,
  AppState,
  AssociationSettings,
  DeuilReason,
  InternalMessage,
  Loan,
  Member,
  ReminderEngineState,
  MemberEntry,
  MemberPoste,
  MonthSession,
  SessionBureau,
  YearEndSettlement,
} from '../types'
import { DEFAULT_ASSOCIATION_SETTINGS, emptySessionBureau } from '../types'

type MemberProfilePatch = {
  nom: string
  prenom: string
  poste: MemberPoste
  adresse: string
  nomPere: string
  nomMere: string
  enfants: string
  mari: string
  telephone: string
  accessCode?: string
}

type Action =
  | { type: 'SET_REVISION'; revision: number }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<AssociationSettings> }
  | {
      type: 'ADD_MEMBER'
      nom: string
      prenom: string
      poste: MemberPoste
      adresse?: string
      nomPere?: string
      nomMere?: string
      enfants?: string
      mari?: string
      telephone?: string
      accessCode?: string
    }
  | { type: 'UPDATE_MEMBER'; id: string; nom: string; prenom: string; poste: MemberPoste }
  | { type: 'UPDATE_MEMBER_PROFILE'; id: string; data: MemberProfilePatch }
  | { type: 'DELETE_MEMBER'; id: string }
  | { type: 'ENSURE_SESSION'; year: number; month: number; day: number }
  | { type: 'SET_SESSION_DATE'; day: number; month: number; year: number }
  | { type: 'TOGGLE_BENEFICIARY'; memberId: string }
  | { type: 'SET_BENEFICIARY_AMOUNT'; memberId: string; amount: number }
  | { type: 'SET_ALL_BENEFICIARY_AMOUNTS'; amounts: Record<string, number> }
  | { type: 'UPDATE_ENTRY'; memberId: string; field: keyof MemberEntry; value: number }
  | { type: 'SET_COMPTE_RENDU'; text: string }
  | {
      type: 'SET_SESSION_BUREAU'
      field: keyof SessionBureau
      memberId: string | null
    }
  | { type: 'DELETE_LOAN'; loanId: string }
  | {
      type: 'MARK_YEAR_PAID'
      year: number
      paid: boolean
      snapshot?: YearEndSettlement
    }
  | { type: 'SELECT_SESSION'; id: string }
  | { type: 'HYDRATE'; state: AppState }
  | {
      type: 'RECORD_DEUIL'
      beneficiaryId: string
      reason: DeuilReason
      date: string
    }
  | {
      type: 'RECORD_NAISSANCE'
      beneficiaryId: string
      date: string
      note?: string
    }
  | { type: 'REPLENISH_AID'; memberId: string; amount: number }
  | { type: 'CLOSE_SESSION'; closedByRole?: string }
  | { type: 'REOPEN_SESSION' }
  | { type: 'SET_RETOUR_EN_CAISSE_USED'; amount: number }
  | { type: 'GENERATE_MONTHLY_REMINDERS' }
  | { type: 'RUN_REMINDER_ENGINE'; force?: boolean }
  | { type: 'MARK_MESSAGE_READ'; id: string }
  | { type: 'MARK_ALL_MESSAGES_READ'; memberId?: string }
  | { type: 'DELETE_MESSAGE'; id: string }
  | { type: 'DELETE_MESSAGES'; memberId?: string }

function todayParts() {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

function pickBureauMember(
  id: string | null | undefined,
  memberIds: Set<string>,
): string | null {
  return id && memberIds.has(id) ? id : null
}

function normalizeSessionBureau(
  session: MonthSession,
  memberIds: Set<string>,
): SessionBureau {
  const raw = session.bureau ?? emptySessionBureau()
  return {
    presidentId: pickBureauMember(raw.presidentId, memberIds),
    tresorierId: pickBureauMember(raw.tresorierId, memberIds),
    censeurId: pickBureauMember(raw.censeurId, memberIds),
    commissaireId: pickBureauMember(raw.commissaireId, memberIds),
  }
}

function syncEntriesWithMembers(session: MonthSession, members: Member[]): MonthSession {
  const byId = new Map(session.entries.map((e) => [e.memberId, e]))
  const memberIds = new Set(members.map((m) => m.id))
  const normalized = withNormalizedBeneficiaries(session)
  return {
    ...normalized,
    entries: members.map((m) => {
      const prev = byId.get(m.id)
      return prev
        ? {
            ...emptyEntry(m.id),
            ...prev,
            emprunt: prev.emprunt ?? 0,
            remboursementInteret: prev.remboursementInteret ?? 0,
            // Anciennes données : l'épargne était saisie dans fond de caisse
            epargne:
              prev.epargne != null
                ? Number(prev.epargne) || 0
                : Number(prev.fondDeCaisse) || 0,
          }
        : emptyEntry(m.id)
    }),
    beneficiaries: normalizeSessionBeneficiaries(normalized).filter((b) =>
      memberIds.has(b.memberId),
    ),
    bureau: normalizeSessionBureau(session, memberIds),
    beneficiaryId: null,
    closed: Boolean(session.closed),
    closedAt: session.closedAt,
    closedByRole: session.closedByRole,
  }
}

function migrateLoan(raw: Record<string, unknown>): Loan | null {
  if (raw.remainingPrincipal != null && raw.originalAmount != null) {
    return normalizeLoan({
      id: String(raw.id),
      memberId: String(raw.memberId),
      sessionId: String(raw.sessionId ?? ''),
      originalAmount: Number(raw.originalAmount),
      remainingPrincipal: Number(raw.remainingPrincipal),
      interestRate: Number(raw.interestRate ?? 0.05),
      borrowDate: String(raw.borrowDate),
      dueDate: String(raw.dueDate),
      status: raw.status === 'rembourse' ? 'rembourse' : 'actif',
      payments: Array.isArray(raw.payments)
        ? (raw.payments as Loan['payments'])
        : [],
      repaidAt: raw.repaidAt ? String(raw.repaidAt) : undefined,
      currentPeriodInterest: Number(raw.currentPeriodInterest ?? NaN),
      currentPeriodInterestPaid: Number(raw.currentPeriodInterestPaid ?? 0),
    })
  }

  // Ancien format → converti
  const amount = Number(raw.amount ?? 0)
  if (!amount) return null
  return normalizeLoan({
    id: String(raw.id),
    memberId: String(raw.memberId),
    sessionId: String(raw.sessionId ?? ''),
    originalAmount: amount,
    remainingPrincipal: raw.status === 'rembourse' ? 0 : amount,
    interestRate: Number(raw.interestRate ?? 0.05),
    borrowDate: String(raw.borrowDate),
    dueDate: String(raw.dueDate),
    status: raw.status === 'rembourse' ? 'rembourse' : 'actif',
    payments: [],
    repaidAt: raw.repaidAt ? String(raw.repaidAt) : undefined,
    currentPeriodInterest: Number.NaN,
    currentPeriodInterestPaid: 0,
  })
}

function migrateState(raw: AppState): AppState {
  const loans = (raw.loans ?? [])
    .map((l) => migrateLoan(l as unknown as Record<string, unknown>))
    .filter((l): l is Loan => l != null)

  const members = raw.members.map((m) => normalizeMember(m))
  const syncedSessions: MonthSession[] = raw.sessions.map((s) => {
    const synced = syncEntriesWithMembers(s, members)
    return {
      ...synced,
      retourEnCaisseCredited: synced.retourEnCaisseCredited || 0,
      retourEnCaisseUsed: synced.retourEnCaisseUsed || 0,
    }
  })

  // Une séance par mois (12 mois / an) + couverture retour en caisse si besoin
  const sessions: MonthSession[] = applyRetourCoversToSessions(
    dedupeSessionsByMonth(syncedSessions),
  ).map((s) => ({
    ...s,
    retourEnCaisseUsed: s.retourEnCaisseUsed || 0,
    retourEnCaisseCredited: s.retourEnCaisseCredited || 0,
  }))

  const currentStillExists = sessions.some((s) => s.id === raw.currentSessionId)
  const currentSessionId = currentStillExists
    ? raw.currentSessionId
    : sessions[sessions.length - 1]?.id ?? null

  const settings = normalizeSettings(raw.settings)
  const messages: InternalMessage[] = Array.isArray(raw.messages)
    ? raw.messages.map((m) => ({
        id: String(m.id),
        memberId: String(m.memberId),
        kind:
          m.kind === 'custom'
            ? 'custom'
            : m.kind === 'session_report'
              ? 'session_report'
              : 'monthly_reminder',
        title: String(m.title || ''),
        body: String(m.body || ''),
        lines: Array.isArray(m.lines)
          ? m.lines.map((l) => ({
              label: String(l.label || ''),
              amount: Number(l.amount) || 0,
            }))
          : [],
        totalToBring: Number(m.totalToBring) || 0,
        sessionId: m.sessionId ? String(m.sessionId) : null,
        year: Number(m.year) || 0,
        month: Number(m.month) || 0,
        createdAt: String(m.createdAt || new Date().toISOString()),
        readAt: m.readAt ? String(m.readAt) : null,
      }))
    : []
  return {
    ...raw,
    revision: Number(raw.revision || 0),
    settings,
    members,
    yearSettlements: raw.yearSettlements ?? [],
    aidFundBalances: ensureAidBalances(
      raw.aidFundBalances,
      members,
      settings.fondAideCible,
    ),
    aidEvents: (raw.aidEvents ?? []).map((e) =>
      normalizeAidEvent(e as Partial<AidEvent> & Record<string, unknown>),
    ),
    sessions,
    currentSessionId,
    loans: accrueLoansToDate(
      loans,
      latestSessionAsOfDate(sessions),
      loanRulesFromSettings(settings),
    ),
    retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
    messages,
    reminderEngine: normalizeReminderEngine(raw.reminderEngine),
  }
}

function normalizeReminderEngine(
  raw: AppState['reminderEngine'] | undefined,
): ReminderEngineState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_REMINDER_ENGINE }
  return {
    lastRunAt: raw.lastRunAt ? String(raw.lastRunAt) : null,
    lastRunYm: raw.lastRunYm ? String(raw.lastRunYm) : null,
    lastMemberCount: Number(raw.lastMemberCount) || 0,
    lastLog: String(raw.lastLog || EMPTY_REMINDER_ENGINE.lastLog),
  }
}

function buildFreshState(): AppState {
  const members = createFixedMembers()
  const { year, month, day } = todayParts()
  const session = createSession(year, month, day, members)
  return {
    members,
    sessions: [session],
    loans: [],
    yearSettlements: [],
    settings: normalizeSettings(undefined),
    aidFundBalances: defaultAidBalances(
      members,
      DEFAULT_ASSOCIATION_SETTINGS.fondAideCible,
    ),
    aidEvents: [],
    retourEnCaisseBalance: 0,
    currentSessionId: session.id,
    messages: [],
    reminderEngine: { ...EMPTY_REMINDER_ENGINE },
    revision: 0,
  }
}

function initialState(): AppState {
  return buildFreshState()
}

function currentSession(state: AppState): MonthSession | undefined {
  return state.sessions.find((s) => s.id === state.currentSessionId)
}

function isSessionClosed(state: AppState): boolean {
  return Boolean(currentSession(state)?.closed)
}

const CLOSED_BLOCKED: Action['type'][] = [
  'TOGGLE_BENEFICIARY',
  'SET_BENEFICIARY_AMOUNT',
  'SET_ALL_BENEFICIARY_AMOUNTS',
  'UPDATE_ENTRY',
  'SET_COMPTE_RENDU',
  'SET_SESSION_BUREAU',
  'DELETE_LOAN',
  'RECORD_DEUIL',
  'RECORD_NAISSANCE',
  'REPLENISH_AID',
  'SET_RETOUR_EN_CAISSE_USED',
]

function reducer(state: AppState, action: Action): AppState {
  if (
    isSessionClosed(state) &&
    (CLOSED_BLOCKED as string[]).includes(action.type)
  ) {
    return state
  }

  switch (action.type) {
    case 'HYDRATE':
      return action.state

    case 'SET_REVISION':
      if (state.revision === action.revision) return state
      return { ...state, revision: action.revision }

    case 'UPDATE_SETTINGS':
      return {
        ...state,
        settings: normalizeSettings({
          ...settingsFromState(state),
          ...action.settings,
        }),
      }

    case 'CLOSE_SESSION': {
      const session = currentSession(state)
      if (!session || session.closed) return state
      const stamp = new Date().toISOString()
      const credited = sessionRetourLeftover(session)
      const closedSession = {
        ...session,
        closed: true,
        closedAt: stamp,
        closedByRole: action.closedByRole || 'Bureau du jour',
        retourEnCaisseCredited: credited,
      }
      const sessions = state.sessions.map((s) =>
        s.id === session.id ? closedSession : s,
      )
      const cfg = settingsFromState(state)
      const messages = generateSessionCloseReports(
        state.messages ?? [],
        closedSession,
        sessions,
        state.members,
        state.loans,
        state.aidFundBalances,
        cfg,
      )
      return {
        ...state,
        sessions,
        messages,
        retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
        reminderEngine: {
          ...(state.reminderEngine ?? EMPTY_REMINDER_ENGINE),
          lastRunAt: stamp,
          lastMemberCount: state.members.length,
          lastLog: `Clôture séance ${session.day}/${session.month}/${session.year} : rapport détaillé envoyé à ${state.members.length} membre(s).`,
        },
      }
    }

    case 'REOPEN_SESSION': {
      const session = currentSession(state)
      if (!session || !session.closed) return state
      const sessions = state.sessions.map((s) =>
        s.id === session.id
          ? {
              ...s,
              closed: false,
              closedAt: undefined,
              closedByRole: undefined,
              retourEnCaisseCredited: 0,
            }
          : s,
      )
      return {
        ...state,
        sessions,
        retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
      }
    }

    case 'SET_RETOUR_EN_CAISSE_USED': {
      const session = currentSession(state)
      if (!session) return state
      const max = availableRetourToUse(state.sessions, session)
      const amount = round2(Math.max(0, Math.min(action.amount, max)))
      const sessions = state.sessions.map((s) =>
        s.id === session.id ? { ...s, retourEnCaisseUsed: amount } : s,
      )
      return {
        ...state,
        sessions,
        retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
      }
    }

    case 'ADD_MEMBER': {
      const member: Member = normalizeMember({
        id: uid(),
        nom: toMemberName(action.nom),
        prenom: toMemberName(action.prenom),
        poste: normalizePoste(action.poste),
        createdAt: new Date().toISOString(),
        ...emptyProfileFields(),
        adresse: (action.adresse ?? '').trim(),
        nomPere: toMemberName(action.nomPere ?? ''),
        nomMere: toMemberName(action.nomMere ?? ''),
        enfants: (action.enfants ?? '').trim(),
        mari: toMemberName(action.mari ?? ''),
        telephone: (action.telephone ?? '').trim(),
        accessCode: action.accessCode ?? '',
      })
      const members = [...state.members, member]
      const cible = settingsFromState(state).fondAideCible
      return {
        ...state,
        members,
        aidFundBalances: ensureAidBalances(
          state.aidFundBalances,
          members,
          cible,
        ),
        sessions: state.sessions.map((s) => syncEntriesWithMembers(s, members)),
      }
    }

    case 'UPDATE_MEMBER': {
      const members = state.members.map((m) =>
        m.id === action.id
          ? {
              ...m,
              nom: toMemberName(action.nom),
              prenom: toMemberName(action.prenom),
              poste: normalizePoste(action.poste),
            }
          : m,
      )
      return { ...state, members }
    }

    case 'UPDATE_MEMBER_PROFILE': {
      const members = state.members.map((m) =>
        m.id === action.id
          ? normalizeMember({
              ...m,
              nom: toMemberName(action.data.nom),
              prenom: toMemberName(action.data.prenom),
              poste: normalizePoste(action.data.poste),
              adresse: action.data.adresse.trim(),
              nomPere: toMemberName(action.data.nomPere),
              nomMere: toMemberName(action.data.nomMere),
              enfants: action.data.enfants.trim(),
              mari: toMemberName(action.data.mari),
              telephone: action.data.telephone.trim(),
              accessCode:
                action.data.accessCode !== undefined
                  ? action.data.accessCode
                  : m.accessCode,
            })
          : m,
      )
      return { ...state, members }
    }

    case 'DELETE_MEMBER': {
      const members = state.members.filter((m) => m.id !== action.id)
      const aidFundBalances = { ...state.aidFundBalances }
      delete aidFundBalances[action.id]
      return {
        ...state,
        members,
        aidFundBalances: ensureAidBalances(
          aidFundBalances,
          members,
          settingsFromState(state).fondAideCible,
        ),
        sessions: state.sessions.map((s) => syncEntriesWithMembers(s, members)),
        loans: state.loans.filter((l) => l.memberId !== action.id),
      }
    }

    case 'RECORD_DEUIL': {
      const result = applyDeuil(state, action.beneficiaryId, action.reason, action.date)
      if ('error' in result) {
        console.warn(result.error)
        return state
      }
      return {
        ...state,
        aidFundBalances: result.balances,
        aidEvents: [...state.aidEvents, result.event],
      }
    }

    case 'RECORD_NAISSANCE': {
      const result = applyNaissance(
        state,
        action.beneficiaryId,
        action.date,
        action.note,
      )
      if ('error' in result) {
        console.warn(result.error)
        return state
      }
      return {
        ...state,
        aidEvents: [...state.aidEvents, result.event],
      }
    }

    case 'REPLENISH_AID': {
      const cible = settingsFromState(state).fondAideCible
      return {
        ...state,
        aidFundBalances: replenishAidFund(
          ensureAidBalances(state.aidFundBalances, state.members, cible),
          action.memberId,
          action.amount,
          cible,
        ),
      }
    }

    case 'ENSURE_SESSION': {
      // Une seule séance par mois civil (année = 12 mois)
      const existing = findSessionByYearMonth(
        state.sessions,
        action.year,
        action.month,
      )
      if (existing) {
        const sameDay = existing.day === action.day
        const sessions =
          sameDay || existing.closed
            ? state.sessions
            : state.sessions.map((s) =>
                s.id === existing.id ? { ...s, day: action.day } : s,
              )
        const current = sessions.find((s) => s.id === existing.id)!
        return {
          ...state,
          sessions,
          currentSessionId: existing.id,
          loans: accrueLoansToDate(
            state.loans,
            sessionDateIso(current),
            loanRulesFromSettings(settingsFromState(state)),
          ),
        }
      }
      const session = createSession(
        action.year,
        action.month,
        action.day,
        state.members,
      )
      const sessions = dedupeSessionsByMonth([...state.sessions, session])
      const cfg = settingsFromState(state)
      const loans = accrueLoansToDate(
        state.loans,
        sessionDateIso(session),
        loanRulesFromSettings(cfg),
      )
      const messages = cfg.enableMonthlyReminders
        ? generateMonthlyReminders(
            state.messages ?? [],
            session,
            sessions,
            state.members,
            loans,
            state.aidFundBalances,
            cfg,
          )
        : state.messages ?? []
      return {
        ...state,
        sessions,
        currentSessionId: session.id,
        loans,
        messages,
      }
    }

    case 'SET_SESSION_DATE': {
      const session = currentSession(state)
      if (!session) return state

      // Mois déjà pris → ouvrir cette séance (pas de 2ᵉ séance le même mois)
      const clash = state.sessions.find(
        (s) =>
          s.id !== session.id &&
          s.year === action.year &&
          s.month === action.month,
      )
      if (clash) {
        return { ...state, currentSessionId: clash.id }
      }
      if (session.closed) return state

      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id
            ? { ...s, year: action.year, month: action.month, day: action.day }
            : s,
        ),
      }
    }

    case 'TOGGLE_BENEFICIARY': {
      const session = currentSession(state)
      if (!session) return state
      const maxBenef = settingsFromState(state).maxCotisationBeneficiaries
      const current = normalizeSessionBeneficiaries(session, maxBenef)
      const isRemoving = current.some((b) => b.memberId === action.memberId)
      // Toujours 0 à l'ajout : les montants se saisissent manuellement (plusieurs postulants)
      const next = toggleBeneficiaryList(current, action.memberId, 0, maxBenef)
      if ('error' in next) {
        console.warn(next.error)
        return state
      }
      // Si on passe à 2+ postulants et qu'un seul avait tout le pot, on remet à zéro
      // pour forcer une répartition manuelle claire.
      let beneficiaries = next
      if (!isRemoving && next.length >= 2) {
        const pot = sessionTotals(session).cotisation
        const hadFullPot =
          current.length === 1 &&
          pot > 0 &&
          Math.abs((current[0]?.amount ?? 0) - pot) < 0.02
        if (hadFullPot) {
          beneficiaries = next.map((b) => ({ ...b, amount: 0 }))
        }
      }
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id
            ? { ...s, beneficiaries, beneficiaryId: null }
            : s,
        ),
      }
    }

    case 'SET_BENEFICIARY_AMOUNT': {
      const session = currentSession(state)
      if (!session) return state
      const current = normalizeSessionBeneficiaries(session)
      if (!current.some((b) => b.memberId === action.memberId)) return state
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id
            ? {
                ...s,
                beneficiaries: setBeneficiaryAmountInList(
                  current,
                  action.memberId,
                  action.amount,
                ),
                beneficiaryId: null,
              }
            : s,
        ),
      }
    }

    case 'SET_ALL_BENEFICIARY_AMOUNTS': {
      const session = currentSession(state)
      if (!session) return state
      const current = normalizeSessionBeneficiaries(session)
      const beneficiaries = current.map((b) => ({
        ...b,
        amount:
          action.amounts[b.memberId] != null
            ? Math.max(0, Number(action.amounts[b.memberId]) || 0)
            : b.amount,
      }))
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id
            ? { ...s, beneficiaries, beneficiaryId: null }
            : s,
        ),
      }
    }

    case 'UPDATE_ENTRY': {
      const session = currentSession(state)
      if (!session) return state

      const sessions = state.sessions.map((s) => {
        if (s.id !== session.id) return s
        return {
          ...s,
          entries: s.entries.map((e) =>
            e.memberId === action.memberId
              ? { ...e, [action.field]: action.value }
              : e,
          ),
        }
      })

      const updatedSession = sessions.find((s) => s.id === session.id)!
      let loans = state.loans
      const settings = settingsFromState(state)
      const loanRules = {
        interestRate: settings.loanInterestRate,
        periodMonths: settings.loanPeriodMonths,
        interestAccruesFrom: settings.interestAccruesFrom,
      }

      if (action.field === 'emprunt') {
        let borrowAmount = Math.max(0, action.value)
        if (settings.loanMaxAmount > 0 && borrowAmount > settings.loanMaxAmount) {
          borrowAmount = settings.loanMaxAmount
        }
        if (settings.loanMaxOpenPerMember > 0 && borrowAmount > 0.009) {
          const openCount = loans.filter(
            (l) =>
              l.memberId === action.memberId &&
              l.remainingPrincipal > 0.009,
          ).length
          const alreadyHasLoanThisSession = loans.some(
            (l) =>
              l.memberId === action.memberId &&
              l.sessionId === updatedSession.id,
          )
          if (
            !alreadyHasLoanThisSession &&
            openCount >= settings.loanMaxOpenPerMember
          ) {
            return state
          }
        }
        if (borrowAmount !== action.value) {
          const cappedSessions = sessions.map((s) => {
            if (s.id !== session.id) return s
            return {
              ...s,
              entries: s.entries.map((e) =>
                e.memberId === action.memberId
                  ? { ...e, emprunt: borrowAmount }
                  : e,
              ),
            }
          })
          const cappedSession = cappedSessions.find((s) => s.id === session.id)!
          loans = syncBorrowForSession(
            loans,
            action.memberId,
            cappedSession,
            borrowAmount,
            loanRules,
          )
          loans = accrueLoansToDate(
            loans,
            sessionDateIso(cappedSession),
            loanRules,
          )
          return { ...state, sessions: cappedSessions, loans }
        }
        loans = syncBorrowForSession(
          loans,
          action.memberId,
          updatedSession,
          borrowAmount,
          loanRules,
        )
      }

      if (action.field === 'remboursement') {
        loans = syncRepaymentForSession(
          loans,
          action.memberId,
          updatedSession,
          action.value,
        )
      }

      if (action.field === 'remboursementInteret') {
        if (
          !settings.allowInterestWithoutPrincipal &&
          action.value > 0
        ) {
          const memberLoans = loans.filter((l) => l.memberId === action.memberId)
          const stillOwesCapital = memberLoans.some(
            (l) => l.remainingPrincipal > 0.009,
          )
          if (stillOwesCapital) {
            // Règle association : pas d'intérêts seuls tant que du capital reste
            return state
          }
        }
        loans = syncInterestRepaymentForSession(
          loans,
          action.memberId,
          updatedSession,
          action.value,
        )
      }

      // Recalcule les intérêts cumulés (5 % / N mois) jusqu'à la séance
      loans = accrueLoansToDate(
        loans,
        sessionDateIso(updatedSession),
        loanRules,
      )

      return { ...state, sessions, loans }
    }

    case 'SET_COMPTE_RENDU': {
      const session = currentSession(state)
      if (!session) return state
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id ? { ...s, compteRendu: action.text } : s,
        ),
      }
    }

    case 'SET_SESSION_BUREAU': {
      const session = currentSession(state)
      if (!session) return state
      const bureau = {
        ...(session.bureau ?? emptySessionBureau()),
        [action.field]: action.memberId,
      }
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id ? { ...s, bureau } : s,
        ),
      }
    }

    case 'DELETE_LOAN': {
      const loan = state.loans.find((l) => l.id === action.loanId)
      if (!loan || loan.payments.length > 0) return state

      const sessions = state.sessions.map((s) => {
        if (s.id !== loan.sessionId) return s
        return {
          ...s,
          entries: s.entries.map((e) =>
            e.memberId === loan.memberId ? { ...e, emprunt: 0 } : e,
          ),
        }
      })

      return {
        ...state,
        sessions,
        loans: state.loans.filter((l) => l.id !== action.loanId),
      }
    }

    case 'MARK_YEAR_PAID': {
      const stamp = new Date().toISOString().slice(0, 10)
      const base =
        action.snapshot ??
        state.yearSettlements.find((y) => y.year === action.year) ?? {
          year: action.year,
          lines: [],
          totalEpargne: 0,
          totalInterets: 0,
          totalGeneral: 0,
          verse: false,
        }

      const next = {
        ...base,
        year: action.year,
        verse: action.paid,
        verseAt: action.paid ? stamp : undefined,
      }

      const others = state.yearSettlements.filter((y) => y.year !== action.year)
      return { ...state, yearSettlements: [...others, next] }
    }

    case 'SELECT_SESSION': {
      return { ...state, currentSessionId: action.id }
    }

    case 'GENERATE_MONTHLY_REMINDERS': {
      const session = currentSession(state)
      if (!session) return state
      const cfg = settingsFromState(state)
      const messages = generateMonthlyReminders(
        state.messages ?? [],
        session,
        state.sessions,
        state.members,
        state.loans,
        state.aidFundBalances,
        cfg,
      )
      const now = new Date()
      return {
        ...state,
        messages,
        reminderEngine: {
          lastRunAt: now.toISOString(),
          lastRunYm: `${session.year}-${String(session.month).padStart(2, '0')}`,
          lastMemberCount: state.members.length,
          lastLog: `Envoi manuel : ${state.members.length} message(s) pour la séance du ${session.day}/${session.month}/${session.year}.`,
        },
      }
    }

    case 'RUN_REMINDER_ENGINE': {
      const result = runReminderEngine(state, { force: Boolean(action.force) })
      if (!result.ran) {
        return {
          ...state,
          reminderEngine: {
            ...(state.reminderEngine ?? EMPTY_REMINDER_ENGINE),
            lastLog: result.log,
          },
        }
      }
      return {
        ...state,
        sessions: result.sessions,
        currentSessionId: result.currentSessionId,
        messages: result.messages,
        reminderEngine: result.engine,
      }
    }

    case 'MARK_MESSAGE_READ': {
      const now = new Date().toISOString()
      return {
        ...state,
        messages: (state.messages ?? []).map((m) =>
          m.id === action.id && !m.readAt ? { ...m, readAt: now } : m,
        ),
      }
    }

    case 'MARK_ALL_MESSAGES_READ': {
      const now = new Date().toISOString()
      return {
        ...state,
        messages: (state.messages ?? []).map((m) => {
          if (action.memberId && m.memberId !== action.memberId) return m
          if (m.readAt) return m
          return { ...m, readAt: now }
        }),
      }
    }

    case 'DELETE_MESSAGE': {
      return {
        ...state,
        messages: (state.messages ?? []).filter((m) => m.id !== action.id),
      }
    }

    case 'DELETE_MESSAGES': {
      return {
        ...state,
        messages: (state.messages ?? []).filter((m) =>
          action.memberId ? m.memberId !== action.memberId : false,
        ),
      }
    }

    default:
      return state
  }
}

export function useTontine() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)
  const [ready, setReady] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>(
    'idle',
  )
  const hydrated = useRef(false)
  const saveTimer = useRef<number | null>(null)
  const stateRef = useRef(state)
  const saveChain = useRef(Promise.resolve())
  const saveGen = useRef(0)
  const skipPersist = useRef(false)

  stateRef.current = state

  const persist = (keepalive = false) => {
    if (!hydrated.current) return saveChain.current
    const gen = ++saveGen.current
    const snapshot = stateRef.current
    setSaveStatus('saving')
    saveChain.current = saveChain.current
      .catch(() => undefined)
      .then(() => saveState(snapshot, { keepalive }))
      .then((result) => {
        if (gen !== saveGen.current) return
        if (
          result?.revision != null &&
          result.revision !== stateRef.current.revision
        ) {
          skipPersist.current = true
          dispatch({ type: 'SET_REVISION', revision: result.revision })
        }
        setSaveError(null)
        setSaveStatus('saved')
      })
      .catch((err: unknown) => {
        if (gen !== saveGen.current) return
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Sauvegarde Docker indisponible'
        setSaveError(msg)
        setSaveStatus('idle')
      })
    return saveChain.current
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const saved = await loadState()
      const mirror = loadLocalMirror()
      if (cancelled) return

      const serverWeight = stateWeight(saved)
      const mirrorWeight = mirror?.weight ?? 0
      const serverRev = Number(saved?.revision || 0)
      const mirrorRev = Number(mirror?.state?.revision || 0)
      const activeSlug = getActiveTenantSlug()
      const mirrorSameTenant =
        !mirror?.tenantSlug || !activeSlug || mirror.tenantSlug === activeSlug

      // Miroir plus riche ET plus récent que le serveur → proposer restauration
      if (
        mirror &&
        mirrorSameTenant &&
        mirrorWeight > 1000 &&
        mirrorWeight > serverWeight * 1.5 &&
        mirrorRev > serverRev
      ) {
        const ok = confirm(
          `Une copie locale plus complète a été trouvée dans ce navigateur (${mirrorWeight} vs ${serverWeight}).\n\nRestaurer cette copie pour ne pas perdre tes données ?`,
        )
        if (ok) {
          const migrated = migrateState(mirror.state)
          dispatch({ type: 'HYDRATE', state: migrated })
          try {
            await saveState(migrated, { force: true })
          } catch (err) {
            setSaveError(
              err instanceof Error ? err.message : 'Restauration locale impossible',
            )
          }
          hydrated.current = true
          setReady(true)
          return
        }
      }

      if (saved && saved.members.length > 0) {
        const migrated = migrateState(saved)
        dispatch({ type: 'HYDRATE', state: migrated })
        saveLocalMirror(migrated)
      } else if (mirror && mirror.state.members.length > 0) {
        const migrated = migrateState(mirror.state)
        dispatch({ type: 'HYDRATE', state: migrated })
        try {
          await saveState(migrated)
        } catch {
          /* serveur indisponible : on garde au moins le miroir à l'écran */
        }
      } else {
        const fresh = buildFreshState()
        dispatch({ type: 'HYDRATE', state: fresh })
        try {
          await saveState(fresh)
        } catch {
          /* ignore first write if API down briefly */
        }
      }
      hydrated.current = true
      setReady(true)
      // Moteur batch : en début de mois, analyser chaque membre et envoyer les rappels
      queueMicrotask(() => {
        if (!cancelled) dispatch({ type: 'RUN_REMINDER_ENGINE', force: false })
      })
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Relance le moteur à minuit / au retour sur l'app (onglet visible)
  useEffect(() => {
    if (!ready) return
    const tick = () => dispatch({ type: 'RUN_REMINDER_ENGINE', force: false })
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    const id = window.setInterval(tick, 60 * 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(id)
    }
  }, [ready])

  useEffect(() => {
    if (!hydrated.current) return
    if (skipPersist.current) {
      skipPersist.current = false
      return
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void persist()
    }, 400)
    return () => {
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
    }
  }, [state])

  useEffect(() => {
    const flush = () => {
      if (!hydrated.current) return
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
      void persist(true)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      flush()
    }
  }, [])

  const session = currentSession(state)

  return {
    state,
    session,
    dispatch,
    loans: state.loans as Loan[],
    ready,
    saveError,
    saveStatus,
  }
}
