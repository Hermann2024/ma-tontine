import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

const PLANS = {
  trial: {
    id: 'trial',
    label: 'Essai',
    priceMonthly: 0,
    trialDays: 30,
    maxAdmins: 2,
    features: [
      '1 association',
      'Toutes les fonctions',
      '30 jours sans carte',
    ],
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    priceMonthly: 49.9,
    trialDays: 0,
    maxAdmins: 2,
    features: [
      'Membres illimités',
      'PDF intérêts, séances, situations',
      'Sauvegardes',
      '2 administrateurs',
    ],
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    priceMonthly: 99.9,
    trialDays: 0,
    maxAdmins: 10,
    features: [
      'Tout Standard',
      'Jusqu’à 10 administrateurs',
      'Backup cloud',
      'Support prioritaire',
    ],
  },
}

function emptyRegistry() {
  return {
    users: [],
    tenants: [],
    memberships: [],
    sessions: [],
    subscriptions: [],
  }
}

export function createRegistry(dataDir) {
  const saasDir = path.join(dataDir, 'saas')
  const registryFile = path.join(saasDir, 'registry.json')
  fs.mkdirSync(saasDir, { recursive: true })

  function read() {
    try {
      if (!fs.existsSync(registryFile)) return emptyRegistry()
      const raw = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
      return {
        users: Array.isArray(raw.users) ? raw.users : [],
        tenants: Array.isArray(raw.tenants) ? raw.tenants : [],
        memberships: Array.isArray(raw.memberships) ? raw.memberships : [],
        sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
        subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions : [],
      }
    } catch (err) {
      console.error('Lecture registry impossible:', err)
      return emptyRegistry()
    }
  }

  function write(data) {
    const tmp = `${registryFile}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, registryFile)
  }

  function uid() {
    return crypto.randomUUID()
  }

  function slugify(name) {
    return String(name || 'association')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'association'
  }

  function uniqueSlug(base, tenants) {
    let slug = slugify(base)
    let i = 2
    while (tenants.some((t) => t.slug === slug)) {
      slug = `${slugify(base)}-${i}`
      i += 1
    }
    return slug
  }

  function publicUser(user) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
    }
  }

  function publicTenant(tenant, subscription) {
    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      createdAt: tenant.createdAt,
      plan: subscription?.plan || 'trial',
      status: subscription?.status || 'trialing',
      trialEndsAt: subscription?.trialEndsAt || null,
    }
  }

  function findUserByEmail(email) {
    const e = String(email || '').trim().toLowerCase()
    return read().users.find((u) => u.email === e) || null
  }

  function findUserById(id) {
    return read().users.find((u) => u.id === id) || null
  }

  function findTenantBySlug(slug) {
    return read().tenants.find((t) => t.slug === slug) || null
  }

  function findTenantById(id) {
    return read().tenants.find((t) => t.id === id) || null
  }

  function membershipFor(userId, tenantId) {
    return (
      read().memberships.find(
        (m) => m.userId === userId && m.tenantId === tenantId,
      ) || null
    )
  }

  function subscriptionFor(tenantId) {
    return read().subscriptions.find((s) => s.tenantId === tenantId) || null
  }

  function tenantsForUser(userId) {
    const data = read()
    return data.memberships
      .filter((m) => m.userId === userId)
      .map((m) => {
        const tenant = data.tenants.find((t) => t.id === m.tenantId)
        if (!tenant) return null
        return {
          ...publicTenant(tenant, subscriptionFor(tenant.id)),
          role: m.role,
          memberRecordId: m.memberRecordId || null,
        }
      })
      .filter(Boolean)
  }

  async function register({ email, password, name, associationName }) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanName = String(name || '').trim() || 'Responsable'
    const asso =
      String(associationName || '').trim() || 'Mon association'
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw Object.assign(new Error('E-mail invalide'), { status: 400 })
    }
    if (!password || String(password).length < 8) {
      throw Object.assign(new Error('Mot de passe : 8 caractères minimum'), {
        status: 400,
      })
    }
    const data = read()
    if (data.users.some((u) => u.email === cleanEmail)) {
      throw Object.assign(new Error('Cet e-mail est déjà utilisé'), {
        status: 409,
      })
    }

    const user = {
      id: uid(),
      email: cleanEmail,
      name: cleanName,
      passwordHash: await bcrypt.hash(String(password), 10),
      createdAt: new Date().toISOString(),
    }
    const tenant = {
      id: uid(),
      slug: uniqueSlug(asso, data.tenants),
      name: asso,
      createdAt: new Date().toISOString(),
    }
    const membership = {
      id: uid(),
      userId: user.id,
      tenantId: tenant.id,
      role: 'owner',
      createdAt: new Date().toISOString(),
    }
    const trialEnds = new Date()
    trialEnds.setDate(trialEnds.getDate() + PLANS.trial.trialDays)
    const subscription = {
      id: uid(),
      tenantId: tenant.id,
      plan: 'trial',
      status: 'trialing',
      trialEndsAt: trialEnds.toISOString(),
      updatedAt: new Date().toISOString(),
    }

    data.users.push(user)
    data.tenants.push(tenant)
    data.memberships.push(membership)
    data.subscriptions.push(subscription)
    write(data)

    return {
      user: publicUser(user),
      tenant: publicTenant(tenant, subscription),
      role: 'owner',
    }
  }

  /**
   * Inscription adhérent : e-mail + mot de passe + code membre
   * (défini par le bureau sur la fiche). Lie le compte au Member.id.
   */
  async function registerMember({
    email,
    password,
    name,
    tenantSlug,
    memberAccessCode,
    findMemberByAccessCode,
  }) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanName = String(name || '').trim() || 'Adhérent'
    const slug = String(tenantSlug || '').trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw Object.assign(new Error('E-mail invalide'), { status: 400 })
    }
    if (!password || String(password).length < 8) {
      throw Object.assign(new Error('Mot de passe : 8 caractères minimum'), {
        status: 400,
      })
    }
    if (!slug) {
      throw Object.assign(new Error('Association manquante'), { status: 400 })
    }
    if (typeof findMemberByAccessCode !== 'function') {
      throw Object.assign(new Error('Validation membre indisponible'), {
        status: 500,
      })
    }

    const tenant = findTenantBySlug(slug)
    if (!tenant) {
      throw Object.assign(new Error('Association introuvable'), { status: 404 })
    }

    const matched = findMemberByAccessCode(memberAccessCode)
    if (!matched || !matched.id) {
      throw Object.assign(
        new Error('Code membre incorrect — demande-le au bureau'),
        { status: 403 },
      )
    }

    const data = read()
    if (data.users.some((u) => u.email === cleanEmail)) {
      throw Object.assign(new Error('Cet e-mail est déjà utilisé'), {
        status: 409,
      })
    }
    const alreadyLinked = data.memberships.some(
      (m) =>
        m.tenantId === tenant.id &&
        m.role === 'member' &&
        m.memberRecordId === matched.id,
    )
    if (alreadyLinked) {
      throw Object.assign(
        new Error('Ce membre a déjà un compte — connecte-toi'),
        { status: 409 },
      )
    }

    const user = {
      id: uid(),
      email: cleanEmail,
      name: cleanName,
      passwordHash: await bcrypt.hash(String(password), 10),
      createdAt: new Date().toISOString(),
    }
    const membership = {
      id: uid(),
      userId: user.id,
      tenantId: tenant.id,
      role: 'member',
      memberRecordId: matched.id,
      createdAt: new Date().toISOString(),
    }
    data.users.push(user)
    data.memberships.push(membership)
    write(data)

    return {
      user: publicUser(user),
      tenant: publicTenant(tenant, subscriptionFor(tenant.id)),
      role: 'member',
      memberRecordId: matched.id,
    }
  }

  async function verifyLogin(email, password) {
    const user = findUserByEmail(email)
    if (!user) {
      throw Object.assign(new Error('Identifiants incorrects'), { status: 401 })
    }
    const ok = await bcrypt.compare(String(password || ''), user.passwordHash)
    if (!ok) {
      throw Object.assign(new Error('Identifiants incorrects'), { status: 401 })
    }
    return publicUser(user)
  }

  function createSession(userId) {
    const data = read()
    const token = crypto.randomBytes(32).toString('hex')
    const session = {
      id: uid(),
      token,
      userId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
    }
    data.sessions = data.sessions.filter(
      (s) => s.userId !== userId && new Date(s.expiresAt) > new Date(),
    )
    data.sessions.push(session)
    write(data)
    return session
  }

  function getSession(token) {
    if (!token) return null
    const data = read()
    const session = data.sessions.find((s) => s.token === token)
    if (!session) return null
    if (new Date(session.expiresAt) <= new Date()) {
      data.sessions = data.sessions.filter((s) => s.id !== session.id)
      write(data)
      return null
    }
    const user = data.users.find((u) => u.id === session.userId)
    if (!user) return null
    return { session, user: publicUser(user) }
  }

  function destroySession(token) {
    const data = read()
    data.sessions = data.sessions.filter((s) => s.token !== token)
    write(data)
  }

  function ensureTenantRecord({ slug, name, ownerUserId }) {
    const data = read()
    let tenant = data.tenants.find((t) => t.slug === slug)
    if (!tenant) {
      tenant = {
        id: uid(),
        slug,
        name,
        createdAt: new Date().toISOString(),
      }
      data.tenants.push(tenant)
    }
    if (ownerUserId && !membershipFor(ownerUserId, tenant.id)) {
      data.memberships.push({
        id: uid(),
        userId: ownerUserId,
        tenantId: tenant.id,
        role: 'owner',
        createdAt: new Date().toISOString(),
      })
    }
    if (!subscriptionFor(tenant.id)) {
      const trialEnds = new Date()
      trialEnds.setDate(trialEnds.getDate() + 3650) // legacy seed: long trial
      data.subscriptions.push({
        id: uid(),
        tenantId: tenant.id,
        plan: 'pro',
        status: 'active',
        trialEndsAt: null,
        updatedAt: new Date().toISOString(),
      })
    }
    write(data)
    return tenant
  }

  async function ensureOwnerUser({ email, password, name }) {
    const existing = findUserByEmail(email)
    if (existing) return publicUser(existing)
    const data = read()
    const user = {
      id: uid(),
      email: String(email).trim().toLowerCase(),
      name: name || 'Administrateur',
      passwordHash: await bcrypt.hash(password, 10),
      createdAt: new Date().toISOString(),
    }
    data.users.push(user)
    write(data)
    return publicUser(user)
  }

  function setSubscription(tenantId, { plan, status }) {
    const data = read()
    let sub = data.subscriptions.find((s) => s.tenantId === tenantId)
    if (!sub) {
      sub = {
        id: uid(),
        tenantId,
        plan: plan || 'trial',
        status: status || 'trialing',
        trialEndsAt: null,
        updatedAt: new Date().toISOString(),
      }
      data.subscriptions.push(sub)
    } else {
      if (plan) sub.plan = plan
      if (status) sub.status = status
      sub.updatedAt = new Date().toISOString()
    }
    write(data)
    return sub
  }

  function listPlans() {
    return Object.values(PLANS)
  }

  return {
    PLANS,
    read,
    register,
    registerMember,
    verifyLogin,
    createSession,
    getSession,
    destroySession,
    findTenantBySlug,
    findTenantById,
    membershipFor,
    subscriptionFor,
    tenantsForUser,
    ensureTenantRecord,
    ensureOwnerUser,
    setSubscription,
    listPlans,
    publicTenant,
    publicUser,
  }
}
