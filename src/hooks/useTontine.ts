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
  createSession,
  emptyEntry,
  syncBorrowForSession,
  syncRepaymentForSession,
} from '../lib/finance'
import {
  createFixedMembers,
  emptyProfileFields,
  normalizeMember,
  normalizePoste,
  toMemberName,
} from '../lib/members'
import { loadState, saveState, uid } from '../lib/storage'
import type {
  AidEvent,
  AppState,
  DeuilReason,
  Loan,
  Member,
  MemberEntry,
  MemberPoste,
  MonthSession,
  YearEndSettlement,
} from '../types'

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
}

type Action =
  | { type: 'ADD_MEMBER'; nom: string; prenom: string; poste: MemberPoste }
  | { type: 'UPDATE_MEMBER'; id: string; nom: string; prenom: string; poste: MemberPoste }
  | { type: 'UPDATE_MEMBER_PROFILE'; id: string; data: MemberProfilePatch }
  | { type: 'DELETE_MEMBER'; id: string }
  | { type: 'ENSURE_SESSION'; year: number; month: number; day: number }
  | { type: 'SET_SESSION_DATE'; day: number; month: number; year: number }
  | { type: 'SET_BENEFICIARY'; memberId: string | null }
  | { type: 'UPDATE_ENTRY'; memberId: string; field: keyof MemberEntry; value: number }
  | { type: 'SET_COMPTE_RENDU'; text: string }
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

function todayParts() {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

function syncEntriesWithMembers(session: MonthSession, members: Member[]): MonthSession {
  const byId = new Map(session.entries.map((e) => [e.memberId, e]))
  return {
    ...session,
    entries: members.map((m) => {
      const prev = byId.get(m.id)
      return prev
        ? {
            ...emptyEntry(m.id),
            ...prev,
            emprunt: prev.emprunt ?? 0,
          }
        : emptyEntry(m.id)
    }),
    beneficiaryId:
      session.beneficiaryId && members.some((m) => m.id === session.beneficiaryId)
        ? session.beneficiaryId
        : null,
  }
}

function migrateLoan(raw: Record<string, unknown>): Loan | null {
  if (raw.remainingPrincipal != null && raw.originalAmount != null) {
    return {
      id: String(raw.id),
      memberId: String(raw.memberId),
      sessionId: String(raw.sessionId ?? ''),
      originalAmount: Number(raw.originalAmount),
      remainingPrincipal: Number(raw.remainingPrincipal),
      interestRate: Number(raw.interestRate ?? 0.05),
      borrowDate: String(raw.borrowDate),
      dueDate: String(raw.dueDate),
      status: raw.status === 'rembourse' ? 'rembourse' : 'actif',
      payments: Array.isArray(raw.payments) ? (raw.payments as Loan['payments']) : [],
      repaidAt: raw.repaidAt ? String(raw.repaidAt) : undefined,
    }
  }

  // Ancien format → converti
  const amount = Number(raw.amount ?? 0)
  if (!amount) return null
  return {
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
  }
}

function migrateState(raw: AppState): AppState {
  const loans = (raw.loans ?? [])
    .map((l) => migrateLoan(l as unknown as Record<string, unknown>))
    .filter((l): l is Loan => l != null)

  const members = raw.members.map((m) => normalizeMember(m))

  return {
    ...raw,
    members,
    yearSettlements: raw.yearSettlements ?? [],
    aidFundBalances: ensureAidBalances(raw.aidFundBalances, members),
    aidEvents: (raw.aidEvents ?? []).map((e) =>
      normalizeAidEvent(e as Partial<AidEvent> & Record<string, unknown>),
    ),
    sessions: raw.sessions.map((s) => syncEntriesWithMembers(s, members)),
    loans,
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
    aidFundBalances: defaultAidBalances(members),
    aidEvents: [],
    currentSessionId: session.id,
  }
}

function initialState(): AppState {
  return buildFreshState()
}

function currentSession(state: AppState): MonthSession | undefined {
  return state.sessions.find((s) => s.id === state.currentSessionId)
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'HYDRATE':
      return action.state

    case 'ADD_MEMBER': {
      const member: Member = normalizeMember({
        id: uid(),
        nom: toMemberName(action.nom),
        prenom: toMemberName(action.prenom),
        poste: normalizePoste(action.poste),
        createdAt: new Date().toISOString(),
        ...emptyProfileFields(),
      })
      const members = [...state.members, member]
      return {
        ...state,
        members,
        aidFundBalances: ensureAidBalances(state.aidFundBalances, members),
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
        aidFundBalances: ensureAidBalances(aidFundBalances, members),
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
      return {
        ...state,
        aidFundBalances: replenishAidFund(
          ensureAidBalances(state.aidFundBalances, state.members),
          action.memberId,
          action.amount,
        ),
      }
    }

    case 'ENSURE_SESSION': {
      const existing = state.sessions.find(
        (s) =>
          s.year === action.year &&
          s.month === action.month &&
          s.day === action.day,
      )
      if (existing) {
        return { ...state, currentSessionId: existing.id }
      }
      const session = createSession(action.year, action.month, action.day, state.members)
      return {
        ...state,
        sessions: [...state.sessions, session],
        currentSessionId: session.id,
      }
    }

    case 'SET_SESSION_DATE': {
      const session = currentSession(state)
      if (!session) return state

      const clash = state.sessions.find(
        (s) =>
          s.id !== session.id &&
          s.year === action.year &&
          s.month === action.month &&
          s.day === action.day,
      )
      if (clash) {
        return { ...state, currentSessionId: clash.id }
      }

      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id
            ? { ...s, year: action.year, month: action.month, day: action.day }
            : s,
        ),
      }
    }

    case 'SET_BENEFICIARY': {
      const session = currentSession(state)
      if (!session) return state
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === session.id ? { ...s, beneficiaryId: action.memberId } : s,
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

      if (action.field === 'emprunt') {
        loans = syncBorrowForSession(
          loans,
          action.memberId,
          updatedSession,
          action.value,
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

    default:
      return state
  }
}

export function useTontine() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)
  const [ready, setReady] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const hydrated = useRef(false)
  const saveTimer = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const saved = await loadState()
      if (cancelled) return
      if (saved && saved.members.length > 0) {
        dispatch({ type: 'HYDRATE', state: migrateState(saved) })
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
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!hydrated.current) return
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveState(state)
        .then(() => setSaveError(null))
        .catch(() => setSaveError('Sauvegarde Docker indisponible'))
    }, 400)
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [state])

  const session = currentSession(state)

  return {
    state,
    session,
    dispatch,
    loans: state.loans as Loan[],
    ready,
    saveError,
  }
}
