import type { Member, MonthSession } from '../types'

/** Postes du bureau (vue d'ensemble autorisée) */
export const BUREAU_POSTES = [
  'Président',
  'Vice-président',
  'Trésorier',
  'Commissaire au compte',
  'Censeur',
] as const

export function isBureauPoste(poste: string | undefined | null): boolean {
  if (!poste) return false
  return (BUREAU_POSTES as readonly string[]).includes(poste)
}

/** Membre du bureau via son poste ou le bureau de séance du jour */
export function isBureauMember(
  member: Member | undefined | null,
  session?: MonthSession | null,
): boolean {
  if (!member) return false
  if (isBureauPoste(member.poste)) return true
  const b = session?.bureau
  if (!b) return false
  return (
    b.presidentId === member.id ||
    b.tresorierId === member.id ||
    b.censeurId === member.id ||
    b.commissaireId === member.id
  )
}

/**
 * Mode adhérent : identité liée à un membre qui n'est pas du bureau.
 * Sans identité (« Tous ») = mode bureau (compte admin / saisie).
 */
export function isMemberOnlyView(
  linkedMemberId: string | null,
  members: Member[],
  session?: MonthSession | null,
): boolean {
  if (!linkedMemberId) return false
  const me = members.find((m) => m.id === linkedMemberId)
  return !isBureauMember(me, session)
}

export function resolveViewerMember(
  linkedMemberId: string | null,
  members: Member[],
): Member | null {
  if (!linkedMemberId) return null
  return members.find((m) => m.id === linkedMemberId) ?? null
}
