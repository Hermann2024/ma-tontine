import {
  AID_EVENT_KIND_LABELS,
  FOND_AIDE_CIBLE,
  FOND_AIDE_DEUIL,
  NAISSANCE_DON,
  type AidEvent,
  type AidEventKind,
  type AppState,
  type DeuilReason,
  type Member,
} from '../types'
import { round2 } from './finance'
import { normalizeSettings } from './settings'
import { uid } from './storage'

function aidSettings(state?: Pick<AppState, 'settings'>) {
  return normalizeSettings(state?.settings)
}

export function aidEventKindLabel(kind: AidEventKind | string): string {
  return AID_EVENT_KIND_LABELS[kind] ?? String(kind)
}

export function normalizeAidEvent(raw: Partial<AidEvent> & Record<string, unknown>): AidEvent {
  const kind = String(raw.kind ?? 'deuil')
  const defaultReason =
    kind === 'naissance' ? 'Naissance' : kind === 'deuil' ? '' : aidEventKindLabel(kind)
  return {
    id: String(raw.id),
    kind,
    date: String(raw.date),
    year: Number(raw.year ?? String(raw.date ?? '').slice(0, 4)),
    beneficiaryId: String(raw.beneficiaryId),
    reason: String(raw.reason ?? defaultReason),
    amountPerMember: Number(raw.amountPerMember ?? 0),
    totalReceived: Number(raw.totalReceived ?? 0),
    contributorIds: Array.isArray(raw.contributorIds)
      ? raw.contributorIds.map(String)
      : [],
  }
}

export function defaultAidBalances(
  members: Member[],
  cible = FOND_AIDE_CIBLE,
): Record<string, number> {
  const map: Record<string, number> = {}
  for (const m of members) {
    map[m.id] = cible
  }
  return map
}

export function ensureAidBalances(
  balances: Record<string, number> | undefined,
  members: Member[],
  cible = FOND_AIDE_CIBLE,
): Record<string, number> {
  const mapCible = Math.max(0, cible)
  const next = { ...(balances ?? {}) }
  for (const m of members) {
    if (next[m.id] == null) next[m.id] = mapCible
  }
  for (const id of Object.keys(next)) {
    if (!members.some((m) => m.id === id)) delete next[id]
  }
  return next
}

export function aidToReplenish(balance: number, cible = FOND_AIDE_CIBLE): number {
  return round2(Math.max(0, cible - balance))
}

/**
 * Déclare un deuil : chaque autre membre verse du fond d'aide
 * au membre endeuillé. Les fonds doivent ensuite être recomplétés.
 */
export function applyDeuil(
  state: Pick<AppState, 'members' | 'aidFundBalances' | 'aidEvents' | 'settings'>,
  beneficiaryId: string,
  reason: DeuilReason,
  date: string,
): { balances: Record<string, number>; event: AidEvent } | { error: string } {
  const beneficiary = state.members.find((m) => m.id === beneficiaryId)
  if (!beneficiary) return { error: 'Membre introuvable' }

  const cfg = aidSettings(state)
  const deuil = cfg.fondAideDeuil || FOND_AIDE_DEUIL
  const balances = ensureAidBalances(
    state.aidFundBalances,
    state.members,
    cfg.fondAideCible,
  )
  const contributors = state.members.filter((m) => m.id !== beneficiaryId)

  for (const c of contributors) {
    if ((balances[c.id] ?? 0) < deuil) {
      return {
        error: `${c.nom} n'a que ${balances[c.id] ?? 0} € sur le fond d'aide (${deuil} € requis).`,
      }
    }
  }

  const next = { ...balances }
  for (const c of contributors) {
    next[c.id] = round2((next[c.id] ?? 0) - deuil)
  }

  const totalReceived = round2(contributors.length * deuil)
  const event: AidEvent = {
    id: uid(),
    kind: 'deuil',
    date,
    year: Number(date.slice(0, 4)),
    beneficiaryId,
    reason,
    amountPerMember: deuil,
    totalReceived,
    contributorIds: contributors.map((c) => c.id),
  }

  return { balances: next, event }
}

/**
 * Naissance : chaque autre membre verse le don paramétré (hors fond d'aide).
 */
export function applyNaissance(
  state: Pick<AppState, 'members' | 'settings'>,
  beneficiaryId: string,
  date: string,
  note = '',
): { event: AidEvent } | { error: string } {
  const beneficiary = state.members.find((m) => m.id === beneficiaryId)
  if (!beneficiary) return { error: 'Membre introuvable' }
  if (state.members.length < 2) {
    return { error: 'Il faut au moins deux membres pour enregistrer une naissance.' }
  }

  const settings = aidSettings(state)
  const fromCatalog = settings.occasionTypes.find(
    (o) => o.id === 'naissance' && o.enabled,
  )
  const don =
    fromCatalog?.amountPerMember ??
    (settings.naissanceDon || NAISSANCE_DON)
  const contributors = state.members.filter((m) => m.id !== beneficiaryId)
  const totalReceived = round2(contributors.length * don)
  const event: AidEvent = {
    id: uid(),
    kind: 'naissance',
    date,
    year: Number(date.slice(0, 4)),
    beneficiaryId,
    reason: note.trim() || 'Naissance',
    amountPerMember: don,
    totalReceived,
    contributorIds: contributors.map((c) => c.id),
  }

  return { event }
}

/** Recomplète le fond d'aide d'un membre jusqu'à la cible (versement saisi). */
export function replenishAidFund(
  balances: Record<string, number>,
  memberId: string,
  amount: number,
  cible = FOND_AIDE_CIBLE,
): Record<string, number> {
  const current = balances[memberId] ?? cible
  const needed = aidToReplenish(current, cible)
  const paid = round2(Math.min(Math.max(0, amount), needed))
  return {
    ...balances,
    [memberId]: round2(current + paid),
  }
}
