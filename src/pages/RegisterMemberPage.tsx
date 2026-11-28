import { useState } from 'react'

type Props = {
  defaultSlug?: string
  onSuccess: () => void
  onLogin: () => void
  onBack: () => void
  register: (input: {
    email: string
    password: string
    name: string
    tenantSlug: string
    memberAccessCode: string
  }) => Promise<void>
}

export function RegisterMemberPage({
  defaultSlug = 'amis-solidaires',
  onSuccess,
  onLogin,
  onBack,
  register,
}: Props) {
  const [name, setName] = useState('')
  const [tenantSlug, setTenantSlug] = useState(defaultSlug)
  const [memberAccessCode, setMemberAccessCode] = useState('')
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
            await register({
              email,
              password,
              name,
              tenantSlug,
              memberAccessCode,
            })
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
        <h1>Créer mon compte membre</h1>
        <p>
          Installe l&apos;appli sur ton téléphone, puis crée ton accès avec le
          code que le bureau t&apos;a donné. Tu ne verras que ta situation.
        </p>
        <label>
          Ton prénom / nom
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          Association (identifiant)
          <input
            value={tenantSlug}
            onChange={(e) => setTenantSlug(e.target.value.trim().toLowerCase())}
            required
            placeholder="amis-solidaires"
          />
        </label>
        <label>
          Code membre (donné par le bureau)
          <input
            type="password"
            autoComplete="one-time-code"
            value={memberAccessCode}
            onChange={(e) =>
              setMemberAccessCode(
                e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 12),
              )
            }
            required
            minLength={4}
            maxLength={12}
            placeholder="4 à 12 caractères"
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
            required
            minLength={8}
          />
        </label>
        {error && <p className="saas-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Création…' : 'Créer mon compte'}
        </button>
        <p className="saas-switch">
          Déjà inscrit ?{' '}
          <button type="button" className="linkish" onClick={onLogin}>
            Se connecter
          </button>
        </p>
      </form>
    </div>
  )
}
