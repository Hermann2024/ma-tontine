import {
  FOND_AIDE_CIBLE,
  FOND_AIDE_DEUIL,
  NAISSANCE_DON,
  type AidEvent,
  type AppState,
  type DeuilReason,
  type Member,
} from '../types'
import { round2 } from './finance'
import { uid } from './storage'

export function normalizeAidEvent(raw: Partial<AidEvent> & Record<string, unknown>): AidEvent {
  const kind =
    raw.kind === 'naissance' || raw.kind === 'deuil'
      ? raw.kind
      : 'deuil'
  return {
    id: String(raw.id),
    kind,
    date: String(raw.date),
    year: Number(raw.year ?? String(raw.date ?? '').slice(0, 4)),
    beneficiaryId: String(raw.beneficiaryId),
    reason: String(raw.reason ?? (kind === 'naissance' ? 'Naissance' : '')),
    amountPerMember: Number(raw.amountPerMember ?? 0),
    totalReceived: Number(raw.totalReceived ?? 0),
    contributorIds: Array.isArray(raw.contributorIds)
      ? raw.contributorIds.map(String)
      : [],
  }
}

export function defaultAidBalances(members: Member[]): Record<string, number> {
  const map: Record<string, number> = {}
  for (const m of members) {
    map[m.id] = FOND_AIDE_CIBLE
  }
  return map
}

export function ensureAidBalances(
  balances: Record<string, number> | undefined,
  members: Member[],
): Record<string, number> {
  const next = { ...(balances ?? {}) }
  for (const m of members) {
    if (next[m.id] == null) next[m.id] = FOND_AIDE_CIBLE
  }
  for (const id of Object.keys(next)) {
    if (!members.some((m) => m.id === id)) delete next[id]
  }
  return next
}

export function aidToReplenish(balance: number): number {
  return round2(Math.max(0, FOND_AIDE_CIBLE - balance))
}

/**
 * Déclare un deuil : chaque autre membre verse 70 € de son fond d'aide
 * au membre endeuillé. Les fonds doivent ensuite être recomplétés à 200 €.
 */
export function applyDeuil(
  state: Pick<AppState, 'members' | 'aidFundBalances' | 'aidEvents'>,
  beneficiaryId: string,
  reason: DeuilReason,
  date: string,
): { balances: Record<string, number>; event: AidEvent } | { error: string } {
  const beneficiary = state.members.find((m) => m.id === beneficiaryId)
  if (!beneficiary) return { error: 'Membre introuvable' }

  const balances = ensureAidBalances(state.aidFundBalances, state.members)
  const contributors = state.members.filter((m) => m.id !== beneficiaryId)

  for (const c of contributors) {
    if ((balances[c.id] ?? 0) < FOND_AIDE_DEUIL) {
      return {
        error: `${c.nom} n'a que ${balances[c.id] ?? 0} € sur le fond d'aide (70 € requis).`,
      }
    }
  }

  const next = { ...balances }
  for (const c of contributors) {
    next[c.id] = round2((next[c.id] ?? 0) - FOND_AIDE_DEUIL)
  }

  const totalReceived = round2(contributors.length * FOND_AIDE_DEUIL)
  const event: AidEvent = {
    id: uid(),
    kind: 'deuil',
    date,
    year: Number(date.slice(0, 4)),
    beneficiaryId,
    reason,
    amountPerMember: FOND_AIDE_DEUIL,
    totalReceived,
    contributorIds: contributors.map((c) => c.id),
  }

  return { balances: next, event }
}

/**
 * Naissance : chaque autre membre verse 10 € (hors fond d'aide).
 * Occasion ponctuelle — pas de colonne dans le tableau mensuel.
 */
export function applyNaissance(
  state: Pick<AppState, 'members'>,
  beneficiaryId: string,
  date: string,
  note = '',
): { event: AidEvent } | { error: string } {
  const beneficiary = state.members.find((m) => m.id === beneficiaryId)
  if (!beneficiary) return { error: 'Membre introuvable' }
  if (state.members.length < 2) {
    return { error: 'Il faut au moins deux membres pour enregistrer une naissance.' }
  }

  const contributors = state.members.filter((m) => m.id !== beneficiaryId)
  const totalReceived = round2(contributors.length * NAISSANCE_DON)
  const event: AidEvent = {
    id: uid(),
    kind: 'naissance',
    date,
    year: Number(date.slice(0, 4)),
    beneficiaryId,
    reason: note.trim() || 'Naissance',
    amountPerMember: NAISSANCE_DON,
    totalReceived,
    contributorIds: contributors.map((c) => c.id),
  }

  return { event }
}

/** Recomplète le fond d'aide d'un membre jusqu'à 200 € (versement saisi). */
export function replenishAidFund(
  balances: Record<string, number>,
  memberId: string,
  amount: number,
): Record<string, number> {
  const current = balances[memberId] ?? FOND_AIDE_CIBLE
  const needed = aidToReplenish(current)
  const paid = round2(Math.min(Math.max(0, amount), needed))
  return {
    ...balances,
    [memberId]: round2(current + paid),
  }
}
