export type AuthUser = {
  id: string
  email: string
  name: string
  createdAt: string
}

export type AuthTenant = {
  id: string
  slug: string
  name: string
  createdAt: string
  plan: string
  status: string
  trialEndsAt: string | null
  role?: string
  /** Lié si role === 'member' : id du Member dans tontine.json */
  memberRecordId?: string | null
}

export type AuthMe = {
  user: AuthUser
  tenants: AuthTenant[]
}

export type PlanInfo = {
  id: string
  label: string
  priceMonthly: number
  trialDays: number
  maxAdmins: number
  features: string[]
}

const TENANT_KEY = 'ma-tontine-active-tenant'

export function getActiveTenantSlug(): string | null {
  try {
    return localStorage.getItem(TENANT_KEY)
  } catch {
    return null
  }
}

export function setActiveTenantSlug(slug: string): void {
  try {
    localStorage.setItem(TENANT_KEY, slug)
  } catch {
    /* ignore */
  }
}

export async function fetchMe(): Promise<AuthMe | null> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' })
    if (!res.ok) return null
    return (await res.json()) as AuthMe
  } catch {
    return null
  }
}

export async function loginRequest(
  email: string,
  password: string,
): Promise<AuthMe> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = (await res.json()) as AuthMe & { error?: string }
  if (!res.ok) throw new Error(body.error || 'Connexion impossible')
  return body
}

export async function registerRequest(input: {
  email: string
  password: string
  name: string
  associationName: string
}): Promise<AuthMe> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = (await res.json()) as AuthMe & { error?: string }
  if (!res.ok) throw new Error(body.error || 'Inscription impossible')
  return body
}

export async function registerMemberRequest(input: {
  email: string
  password: string
  name: string
  tenantSlug: string
  memberAccessCode: string
}): Promise<AuthMe> {
  const res = await fetch('/api/auth/register-member', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = (await res.json()) as AuthMe & { error?: string }
  if (!res.ok) throw new Error(body.error || 'Inscription membre impossible')
  return body
}

export function isMemberRole(role: string | undefined | null): boolean {
  return role === 'member'
}

export async function logoutRequest(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  })
}

export async function fetchPlans(): Promise<PlanInfo[]> {
  const res = await fetch('/api/plans')
  if (!res.ok) return []
  const body = (await res.json()) as { plans: PlanInfo[] }
  return body.plans || []
}

export function resolveTenantSlug(tenants: AuthTenant[]): string {
  const saved = getActiveTenantSlug()
  if (saved && tenants.some((t) => t.slug === saved)) return saved
  const preferred =
    tenants.find((t) => t.slug === 'amis-solidaires') || tenants[0]
  if (preferred) setActiveTenantSlug(preferred.slug)
  return preferred?.slug || 'amis-solidaires'
}
