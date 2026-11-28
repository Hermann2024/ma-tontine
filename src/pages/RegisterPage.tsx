import { useState } from 'react'

type Props = {
  onSuccess: () => void
  onLogin: () => void
  onBack: () => void
  register: (input: {
    email: string
    password: string
    name: string
    associationName: string
  }) => Promise<void>
}

export function RegisterPage({ onSuccess, onLogin, onBack, register }: Props) {
  const [name, setName] = useState('')
  const [associationName, setAssociationName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  return (
    <div className="saas-shell saas-auth">
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
        ← Accueil
      </button>
      <form
        className="saas-auth-card"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          try {
            await register({ email, password, name, associationName })
            onSuccess()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Erreur')
          } finally {
            setBusy(false)
          }
        }}
      >
        <div className="saas-brand" style={{ marginBottom: '0.35rem' }}>
          Ma <span>Tontine</span>
        </div>
        <h1>Créez l&apos;espace de votre association</h1>
        <p>
          Essai 30 jours — sans carte bancaire. Données isolées par
          association, règles 100&nbsp;% paramétrables.
        </p>
        <label>
          Votre nom
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          Nom de l&apos;association
          <input
            value={associationName}
            onChange={(e) => setAssociationName(e.target.value)}
            required
          />
        </label>
        <label>
          E-mail
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          Mot de passe (8+ caractères)
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
        </label>
        {error && <p className="saas-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Création…' : 'Démarrer l’essai gratuit'}
        </button>
        <p className="saas-switch">
          Déjà un compte ?{' '}
          <button type="button" className="linkish" onClick={onLogin}>
            Se connecter
          </button>
        </p>
      </form>
    </div>
  )
}
