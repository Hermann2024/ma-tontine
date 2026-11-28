const KEY = 'ma-tontine-linked-member'

export function loadLinkedMemberId(tenantSlug: string): string | null {
  try {
    const raw = localStorage.getItem(`${KEY}:${tenantSlug}`)
    return raw || null
  } catch {
    return null
  }
}

export function saveLinkedMemberId(
  tenantSlug: string,
  memberId: string | null,
): void {
  try {
    const k = `${KEY}:${tenantSlug}`
    if (!memberId) localStorage.removeItem(k)
    else localStorage.setItem(k, memberId)
  } catch {
    /* ignore */
  }
}
