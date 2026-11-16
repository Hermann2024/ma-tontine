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
import type {
  AidEvent,
  AppState,
  DeuilReason,
  Loan,
  Member,
  MemberEntry,
  MemberPoste,
  MonthSession,
  SessionBureau,
  YearEndSettlement,
} from '../types'
import { emptySessionBureau } from '../types'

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

  return {
    ...raw,
    members,
    yearSettlements: raw.yearSettlements ?? [],
    aidFundBalances: ensureAidBalances(raw.aidFundBalances, members),
    aidEvents: (raw.aidEvents ?? []).map((e) =>
      normalizeAidEvent(e as Partial<AidEvent> & Record<string, unknown>),
    ),
    sessions,
    currentSessionId,
    loans: accrueLoansToDate(loans, latestSessionAsOfDate(sessions)),
    retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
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
    retourEnCaisseBalance: 0,
    currentSessionId: session.id,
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

    case 'CLOSE_SESSION': {
      const session = currentSession(state)
      if (!session || session.closed) return state
      const stamp = new Date().toISOString()
      const credited = sessionRetourLeftover(session)
      const sessions = state.sessions.map((s) =>
        s.id === session.id
          ? {
              ...s,
              closed: true,
              closedAt: stamp,
              closedByRole: action.closedByRole || 'Bureau du jour',
              retourEnCaisseCredited: credited,
            }
          : s,
      )
      return {
        ...state,
        sessions,
        retourEnCaisseBalance: computeRetourEnCaisseBalance(sessions),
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
          loans: accrueLoansToDate(state.loans, sessionDateIso(current)),
        }
      }
      const session = createSession(
        action.year,
        action.month,
        action.day,
        state.members,
      )
      const sessions = dedupeSessionsByMonth([...state.sessions, session])
      return {
        ...state,
        sessions,
        currentSessionId: session.id,
        loans: accrueLoansToDate(state.loans, sessionDateIso(session)),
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
      const current = normalizeSessionBeneficiaries(session)
      const isRemoving = current.some((b) => b.memberId === action.memberId)
      // Toujours 0 à l'ajout : les montants se saisissent manuellement (plusieurs postulants)
      const next = toggleBeneficiaryList(current, action.memberId, 0)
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

      if (action.field === 'remboursementInteret') {
        loans = syncInterestRepaymentForSession(
          loans,
          action.memberId,
          updatedSession,
          action.value,
        )
      }

      // Recalcule les intérêts cumulés (5 % / 2 mois) jusqu'à la séance
      loans = accrueLoansToDate(loans, sessionDateIso(updatedSession))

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

  stateRef.current = state

  const persist = (keepalive = false) => {
    if (!hydrated.current) return saveChain.current
    const gen = ++saveGen.current
    const snapshot = stateRef.current
    setSaveStatus('saving')
    saveChain.current = saveChain.current
      .catch(() => undefined)
      .then(() => saveState(snapshot, { keepalive }))
      .then(() => {
        if (gen !== saveGen.current) return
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

      // Le miroir navigateur est nettement plus riche → proposer restauration
      if (
        mirror &&
        mirrorWeight > 1000 &&
        mirrorWeight > serverWeight * 1.5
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
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!hydrated.current) return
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
