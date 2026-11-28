const BUREAU_KEY = 'ma-tontine-bureau-unlocked'
const MEMBER_KEY = 'ma-tontine-member-unlocked'

export function sanitizeAccessCode(value: string): string {
  return String(value || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12)
}

export function isBureauUnlocked(tenantSlug: string): boolean {
  try {
    return sessionStorage.getItem(`${BUREAU_KEY}:${tenantSlug}`) === '1'
  } catch {
    return false
  }
}

export function unlockBureau(tenantSlug: string): void {
  try {
    sessionStorage.setItem(`${BUREAU_KEY}:${tenantSlug}`, '1')
  } catch {
    /* ignore */
  }
}

export function lockBureau(tenantSlug: string): void {
  try {
    sessionStorage.removeItem(`${BUREAU_KEY}:${tenantSlug}`)
  } catch {
    /* ignore */
  }
}

function memberUnlockStoreKey(tenantSlug: string): string {
  return `${MEMBER_KEY}:${tenantSlug}`
}

function readUnlockedMembers(tenantSlug: string): string[] {
  try {
    const raw = sessionStorage.getItem(memberUnlockStoreKey(tenantSlug))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((id) => typeof id === 'string' && id)
      : []
  } catch {
    return []
  }
}

function writeUnlockedMembers(tenantSlug: string, ids: string[]): void {
  try {
    sessionStorage.setItem(
      memberUnlockStoreKey(tenantSlug),
      JSON.stringify([...new Set(ids)]),
    )
  } catch {
    /* ignore */
  }
}

export function isMemberUnlocked(
  tenantSlug: string,
  memberId: string,
): boolean {
  if (!memberId) return false
  return readUnlockedMembers(tenantSlug).includes(memberId)
}

export function unlockMember(tenantSlug: string, memberId: string): void {
  if (!memberId) return
  const ids = readUnlockedMembers(tenantSlug)
  if (ids.includes(memberId)) return
  writeUnlockedMembers(tenantSlug, [...ids, memberId])
}

export function lockMember(tenantSlug: string, memberId: string): void {
  writeUnlockedMembers(
    tenantSlug,
    readUnlockedMembers(tenantSlug).filter((id) => id !== memberId),
  )
}

export function lockAllMembers(tenantSlug: string): void {
  try {
    sessionStorage.removeItem(memberUnlockStoreKey(tenantSlug))
  } catch {
    /* ignore */
  }
}

export function verifyBureauAccessCode(
  input: string,
  expected: string,
): boolean {
  const a = sanitizeAccessCode(input)
  const b = sanitizeAccessCode(expected)
  if (!a || !b || b.length < 4) return false
  return a === b
}

/**
 * Accepte le code du membre, ou le code bureau (accès maître à tous les comptes).
 */
export function verifyMemberAccessCode(
  input: string,
  memberCode: string,
  bureauCode: string,
): 'member' | 'bureau' | null {
  const a = sanitizeAccessCode(input)
  if (!a) return null
  if (verifyBureauAccessCode(a, bureauCode)) return 'bureau'
  const expected = sanitizeAccessCode(memberCode)
  if (expected.length >= 4 && a === expected) return 'member'
  return null
}

export function canAccessMemberAccount(
  tenantSlug: string,
  memberId: string,
): boolean {
  return (
    isBureauUnlocked(tenantSlug) || isMemberUnlocked(tenantSlug, memberId)
  )
}
