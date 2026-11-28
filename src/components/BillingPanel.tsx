import { useEffect, useState } from 'react'
import { getActiveTenantSlug, type PlanInfo } from '../lib/auth'

type BillingInfo = {
  tenant: {
    name: string
    slug: string
    plan: string
    status: string
    trialEndsAt: string | null
  }
  plans: PlanInfo[]
  role: string
}

type Props = {
  onClose?: () => void
}

export function BillingPanel({ onClose }: Props) {
  const [info, setInfo] = useState<BillingInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const slug = getActiveTenantSlug()
    if (!slug) return
    const res = await fetch(`/api/tenants/${encodeURIComponent(slug)}/billing`, {
      credentials: 'include',
    })
    if (!res.ok) {
      setError('Impossible de charger l’abonnement')
      return
    }
    setInfo((await res.json()) as BillingInfo)
  }

  useEffect(() => {
    void load()
  }, [])

  const activate = async (plan: string) => {
    const slug = getActiveTenantSlug()
    if (!slug) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(slug)}/billing/activate`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan }),
        },
      )
      const body = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(body.error || 'Activation impossible')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  if (!info) {
    return (
      <section className="panel">
        <p>Chargement de l&apos;abonnement…</p>
      </section>
    )
  }

  return (
    <section className="panel billing-panel">
      <div className="panel-head-row">
        <h2>Abonnement — {info.tenant.name}</h2>
        {onClose && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Fermer
          </button>
        )}
      </div>
      <p>
        Formule actuelle : <strong>{info.tenant.plan}</strong> (
        {info.tenant.status})
        {info.tenant.trialEndsAt
          ? ` · essai jusqu’au ${new Date(info.tenant.trialEndsAt).toLocaleDateString('fr-FR')}`
          : null}
      </p>
      <p className="panel-lead">
        Après l&apos;essai, activez la formule adaptée à votre bureau.
        Activation manuelle (owner / admin) — le paiement en ligne arrivera
        ensuite.
      </p>
      {error && <p className="saas-error">{error}</p>}
      <div className="saas-pricing">
        {info.plans.map((plan) => {
          const recommended = plan.id === 'standard'
          return (
            <article
              key={plan.id}
              className={`saas-plan-card${recommended ? ' is-recommended' : ''}`}
            >
              {recommended && (
                <p className="saas-plan-badge">Recommandé</p>
              )}
              <h3>{plan.label}</h3>
              <p className="saas-price">
                {plan.priceMonthly <= 0
                  ? '0 €'
                  : `${plan.priceMonthly.toFixed(2).replace('.', ',')} €`}
                <span>
                  {plan.priceMonthly <= 0 ? ' / 30 jours' : ' / mois'}
                </span>
              </p>
              <ul>
                {plan.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <button
                type="button"
                className={recommended ? 'btn btn-primary' : 'btn btn-ghost'}
                disabled={busy || info.tenant.plan === plan.id}
                onClick={() => void activate(plan.id)}
              >
                {info.tenant.plan === plan.id ? 'Formule active' : 'Activer'}
              </button>
            </article>
          )
        })}
      </div>
    </section>
  )
}
