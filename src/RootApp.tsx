import { useEffect, useState } from 'react'
import App from './App'
import { BillingPanel } from './components/BillingPanel'
import { PwaInstallBanner } from './components/PwaInstallBanner'
import {
  fetchMe,
  fetchPlans,
  isMemberRole,
  loginRequest,
  logoutRequest,
  registerMemberRequest,
  registerRequest,
  resolveTenantSlug,
  setActiveTenantSlug,
  type AuthMe,
  type PlanInfo,
} from './lib/auth'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterMemberPage } from './pages/RegisterMemberPage'
import { RegisterPage } from './pages/RegisterPage'

type View =
  | 'boot'
  | 'landing'
  | 'login'
  | 'register'
  | 'register-member'
  | 'app'

export default function RootApp() {
  const [view, setView] = useState<View>('boot')
  const [me, setMe] = useState<AuthMe | null>(null)
  const [plans, setPlans] = useState<PlanInfo[]>([])
  const [showBilling, setShowBilling] = useState(false)
  const [appKey, setAppKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [auth, planList] = await Promise.all([fetchMe(), fetchPlans()])
      if (cancelled) return
      setPlans(planList)
      if (auth?.user) {
        const slug = resolveTenantSlug(auth.tenants)
        setActiveTenantSlug(slug)
        setMe(auth)
        setView('app')
      } else {
        setView('landing')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const enterApp = (auth: AuthMe) => {
    const slug = resolveTenantSlug(auth.tenants)
    setActiveTenantSlug(slug)
    setMe(auth)
    setAppKey((k) => k + 1)
    setView('app')
  }

  if (view === 'boot') {
    return (
      <div className="app-shell">
        <p className="boot-msg">Chargement…</p>
      </div>
    )
  }

  if (view === 'landing') {
    return (
      <LandingPage
        plans={plans}
        onLogin={() => setView('login')}
        onRegister={() => setView('register')}
        onRegisterMember={() => setView('register-member')}
      />
    )
  }

  if (view === 'login') {
    return (
      <LoginPage
        onBack={() => setView('landing')}
        onRegister={() => setView('register')}
        onRegisterMember={() => setView('register-member')}
        onSuccess={() => undefined}
        login={async (email, password) => {
          const auth = await loginRequest(email, password)
          enterApp(auth)
        }}
      />
    )
  }

  if (view === 'register') {
    return (
      <RegisterPage
        onBack={() => setView('landing')}
        onLogin={() => setView('login')}
        onSuccess={() => undefined}
        register={async (input) => {
          const auth = await registerRequest(input)
          enterApp(auth)
        }}
      />
    )
  }

  if (view === 'register-member') {
    return (
      <RegisterMemberPage
        defaultSlug="amis-solidaires"
        onBack={() => setView('landing')}
        onLogin={() => setView('login')}
        onSuccess={() => undefined}
        register={async (input) => {
          const auth = await registerMemberRequest(input)
          enterApp(auth)
        }}
      />
    )
  }

  const activeSlug = resolveTenantSlug(me?.tenants || [])
  const tenant =
    me?.tenants.find((t) => t.slug === activeSlug) || me?.tenants[0]
  const memberMode = isMemberRole(tenant?.role)
  const forcedMemberId = memberMode ? tenant?.memberRecordId || null : null

  return (
    <div className="saas-app-wrap">
      <div className="saas-app-bar">
        <div className="saas-app-bar-left">
          <strong>{tenant?.name || 'Ma Tontine'}</strong>
          <span className="saas-pill">
            {memberMode
              ? `membre · ${me?.user.email}`
              : `${tenant?.plan || 'trial'} · ${me?.user.email}`}
          </span>
        </div>
        <div className="saas-app-bar-right">
          {!memberMode && me && me.tenants.length > 1 && (
            <select
              value={activeSlug}
              onChange={(e) => {
                setActiveTenantSlug(e.target.value)
                setAppKey((k) => k + 1)
              }}
            >
              {me.tenants.map((t) => (
                <option key={t.id} value={t.slug}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {!memberMode && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowBilling((v) => !v)}
            >
              Abonnement
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              await logoutRequest()
              setMe(null)
              setView('landing')
            }}
          >
            Déconnexion
          </button>
        </div>
      </div>
      {memberMode && <PwaInstallBanner />}
      {!memberMode && showBilling && (
        <BillingPanel onClose={() => setShowBilling(false)} />
      )}
      <App key={appKey} forcedMemberId={forcedMemberId} />
    </div>
  )
}
