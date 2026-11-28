import { useState } from 'react'

type Props = {
  onSuccess: () => void
  onRegister: () => void
  onRegisterMember?: () => void
  onBack: () => void
  login: (email: string, password: string) => Promise<void>
}

export function LoginPage({
  onSuccess,
  onRegister,
  onRegisterMember,
  onBack,
  login,
}: Props) {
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
            await login(email, password)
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
        <h1>Connexion</h1>
        <p>Accédez à l&apos;espace Ma Tontine de votre association.</p>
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
          Mot de passe
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <p className="saas-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <p className="saas-switch">
          Pas encore de compte ?{' '}
          <button type="button" className="linkish" onClick={onRegister}>
            Créer une association
          </button>
          {onRegisterMember && (
            <>
              {' · '}
              <button
                type="button"
                className="linkish"
                onClick={onRegisterMember}
              >
                Compte membre
              </button>
            </>
          )}
        </p>
      </form>
    </div>
  )
}
