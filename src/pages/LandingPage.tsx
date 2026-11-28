import type { PlanInfo } from '../lib/auth'

type Props = {
  plans: PlanInfo[]
  onLogin: () => void
  onRegister: () => void
  onRegisterMember: () => void
}

const CAPABILITIES = [
  {
    title: 'Membres',
    text: 'Fiches adhérents, postes du bureau, recherche et suivi individuel.',
  },
  {
    title: 'Séances',
    text: 'Cotisations, parts, clôture de réunion et compte rendu PDF.',
  },
  {
    title: 'Caisse & emprunts',
    text: 'Prêts entre membres, intérêts paramétrables, remboursements.',
  },
  {
    title: 'Bilan & PDF',
    text: 'Intérêts d’épargne détaillés, situations, exports prêts à partager.',
  },
  {
    title: 'Solidarité',
    text: 'Fond d’aide, naissances, événements — selon vos règles.',
  },
]

export function LandingPage({
  plans,
  onLogin,
  onRegister,
  onRegisterMember,
}: Props) {
  const orderedPlans = [...plans].sort((a, b) => {
    const order = ['trial', 'standard', 'pro']
    return order.indexOf(a.id) - order.indexOf(b.id)
  })

  return (
    <div className="saas-shell saas-shell--market">
      <header className="saas-top">
        <div className="saas-brand" aria-label="Ma Tontine">
          Ma <span>Tontine</span>
        </div>
        <div className="saas-top-actions">
          <button type="button" className="btn btn-ghost" onClick={onLogin}>
            Connexion
          </button>
          <button type="button" className="btn btn-primary" onClick={onRegister}>
            Essai gratuit
          </button>
        </div>
      </header>

      <section className="saas-hero saas-hero--bleed">
        <p className="saas-brand-hero">Ma Tontine</p>
        <h1>Le logiciel qui gère vos cotisations, emprunts et bilans</h1>
        <p className="saas-lead">
          Pour les associations françaises qui veulent un suivi clair,
          séance après séance — sans tableur fragile.
        </p>
        <div className="saas-cta-row">
          <button type="button" className="btn btn-primary" onClick={onRegister}>
            Essai 30 jours — sans carte
          </button>
          <button type="button" className="btn btn-ghost" onClick={onLogin}>
            J&apos;ai déjà un compte
          </button>
        </div>
        <div className="saas-cta-row" style={{ marginTop: '0.75rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onRegisterMember}
          >
            Je suis membre — installer &amp; créer mon accès
          </button>
        </div>
      </section>

      <section className="saas-section saas-section--capabilities">
        <h2>Ce que ça gère</h2>
        <p className="saas-section-lead">
          Tout le cycle de votre association, dans un seul outil.
        </p>
        <ul className="saas-capability-list">
          {CAPABILITIES.map((item) => (
            <li key={item.title}>
              <strong>{item.title}</strong>
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="saas-section saas-section--audience">
        <h2>Pour qui</h2>
        <p className="saas-section-lead">
          Trésoriers, présidents et bureaux qui gèrent cotisations, prêts
          entre membres et épargne collective — tontine ou association
          classique.
        </p>
      </section>

      <section className="saas-section saas-section--pricing">
        <h2>Formules</h2>
        <p className="saas-section-lead">
          Essai 30 jours sans carte bancaire. Puis choisissez la formule
          adaptée à votre bureau.
        </p>
        <div className="saas-pricing">
          {orderedPlans.map((plan) => {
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
                  onClick={onRegister}
                >
                  {plan.priceMonthly <= 0 ? 'Commencer l’essai' : 'Choisir'}
                </button>
              </article>
            )
          })}
        </div>
      </section>

      <footer className="saas-footer">
        <div className="saas-brand">
          Ma <span>Tontine</span>
        </div>
        <p>
          Logiciel pour associations — données isolées par association.
          Activation d&apos;abonnement par le bureau après l&apos;essai.
        </p>
      </footer>
    </div>
  )
}
